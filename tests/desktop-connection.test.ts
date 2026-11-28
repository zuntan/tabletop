import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,writeFile,chmod,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {desktopConnections,desktopRequestFactory,readDesktopConnection} from '../src/desktop-connection';

test('desktop discovery is private and requests never redirect to another application',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'tabletop-desktop-discovery-')),path=join(folder,'connection.json');
  const token='a'.repeat(64);let received=0;
  const server=createServer((req,res)=>{
    assert.equal(req.headers.authorization,`Bearer ${token}`);assert.equal(req.headers.origin,undefined);
    let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{received++;const input=JSON.parse(body);res.setHeader('Content-Type','application/json');res.end(JSON.stringify({result:input.method==='settings'?{background:{wallpaper:'none'}}:{deskId:'desktop-one',name:'First app',revision:3}}));});
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const port=(server.address() as {port:number}).port;
  try{
    assert.deepEqual((await desktopConnections(path)).desks,[]);
    await writeFile(path,JSON.stringify({port,token,deskId:'desktop-one'}),{mode:0o600});
    assert.equal((await desktopConnections(path)).desks[0].name,'First app');
    const call=desktopRequestFactory(path);
    await assert.rejects(call('desktop-other')({method:'summary'}),/Unknown desktop deskId/);
    assert.equal(received,2,'wrong desk must never receive a request');
    assert.equal((await call('desktop-one')({method:'summary'}) as any).name,'First app');
    if(process.platform!=='win32'){
      await chmod(path,0o644);await assert.rejects(readDesktopConnection(path),/private connection file/);
      assert.deepEqual((await desktopConnections(path)).desks,[]);
    }
  }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await rm(folder,{recursive:true,force:true});}
});
