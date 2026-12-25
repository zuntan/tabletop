import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {desktopProfile} from './desktop-profile';
import {launchDesktop,desktopBinary,until} from './desktop-webdriver';
import {encodeDeskFile,decodeDeskFile} from '../src/desk-file';
import {Desk} from '../src/model';

const svg='<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="blue"/></svg>';
for(const lan of [true,false])test('file roundtrip, unsaved imports and inline data on '+(lan?'LAN policy with TLS':'local TCP'),{skip:!desktopBinary,timeout:125000},async()=>{
 const profile=await desktopProfile(),home=profile.XDG_DATA_HOME;
 const appDir=join(home,'app'),bridgeDir=join(home,'bridge');
 await mkdir(appDir);await mkdir(bridgeDir);
 const app=await launchDesktop({...profile,TABLETOP_TEST_LAN:lan?'1':'0',TABLETOP_ASSET_ROOT:appDir,TABLETOP_SAVE_ROOT:appDir});
 const client=new Client({name:'Archive test',version:'1'});
 const raw=(name:string,args:Record<string,unknown>={})=>client.callTool({name,arguments:args},undefined,{timeout:90000});
 const call=async(name:string,args:Record<string,unknown>={})=>{
   const result=await raw(name,args);
   const text=(result.content as {text:string}[])[0].text;
   if(result.isError)throw Error(text);
   return JSON.parse(text);
 };
 const dirty=()=>app.js("return document.querySelector('.desk-tab-select[aria-selected=true]').textContent.startsWith('●')");
 const status=()=>app.js("return document.querySelector('#desk-file-status').textContent");
 try{
   let uri='';
   await until(async()=>!!(uri=await app.js("return window.__TAURI__.core.invoke('agent_network').then(n=>n.active?.endpoints[0]??'')")));
   assert.equal(uri.startsWith('tls:'),lan);
   await client.connect(new StdioClientTransport({command:process.env.TABLETOP_MCP_BINARY||desktopBinary!,args:['--mcp','--connect',uri]}));
   const path=join(bridgeDir,'机.tabletop');
   await assert.rejects(call('desk_export',{path,deskId:'none'}),/approval/i);
   assert.equal((await call('app_connect')).state,'pending');
   await app.at('#code');
   assert.equal(await app.js("return document.querySelector('.approval code').textContent.includes('LAN')"),lan);
   await app.click('#actions button:last-child');
   await until(async()=> (await app.wd('/window/handles')).length===1);
   await app.wd('/window',{handle:app.main});
   await until(async()=> (await call('desk_connection_info')).connected);
   assert.equal((await call('desk_connection_info')).lan,lan);
   const desk=await call('desk_open'),deskId=desk.deskId;
   const file=(name:string,args:Record<string,unknown>={})=>call('desk_'+name,{deskId,...args});
   const unsaved=await status();assert.equal(await dirty(),false);
   const hostPath=join(appDir,'desk.tabletop');
   if(lan){
     for(const [name,args] of [
       ['desk_open',{path:hostPath}],
       ['desk_load',{deskId,path:hostPath,confirm:true,expectedRevision:desk.revision,expectedSessionId:desk.sessionId}],
       ['desk_save',{deskId,filename:'desk.tabletop'}],
       ['desk_save',{deskId,path:hostPath,overwrite:true}],
       ['desk_pdf',{deskId,path:join(appDir,'test.pdf')}],
       ['desk_asset_read',{deskId,id:'image',exportFile:true}],
       ['desk_asset_import',{deskId,id:'image',source:{path:join(appDir,'image.svg')}}]
     ] as const)await assert.rejects(call(name,args),/disabled for LAN/);
     assert.deepEqual(await readdir(appDir),[]);
   }
   await file('asset_import',{id:'image',source:{svg}});
   await file('execute',{operations:[{kind:'add',object:{type:'text',id:'text',text:'テスト',x:505}}]});
   assert.equal((await file('asset_read',{id:'image'})).svg,svg);
   const image=await raw('desk_raster',{deskId,ids:['image']});
   const [info,png]=image.content as {type:string;text:string;data:string}[];
   assert.equal(png.type,'image');assert.equal(Buffer.from(png.data,'base64')[0],137);
   if(lan)assert.equal(JSON.parse(info.text).path,undefined);
   const rendered=await raw('desk_pdf',{deskId});
   const [details,resource]=rendered.content as {type:string;text:string;resource:{blob:string;mimeType:string}}[];
   assert.notEqual(rendered.isError,true,details.text);
   const pdf=Buffer.from(resource.resource.blob,'base64');
   assert.equal(resource.resource.mimeType,'application/pdf');
   assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
   assert.equal(pdf.length,JSON.parse(details.text).byteLength);
   if(lan)assert.deepEqual(await readdir(appDir),[]);
   const revision=(await file('summary')).revision;
   await assert.rejects(file('export',{path,expectedRevision:revision+1}),/revision/i);
   assert.deepEqual(await readdir(bridgeDir),[]);
   if(!lan)await file('save',{path:hostPath});
   const out=await file('export',{path,expectedRevision:revision});
   const bytes=await readFile(path);
   assert.equal(bytes.length,out.byteLength);
   assert.equal(out.path,path);
   const decoded=await decodeDeskFile(bytes);
   assert.deepEqual(decoded.objects.map(o=>o.id),['image','text']);
   assert.equal(await dirty(),lan);
   assert.equal(await status(),lan?unsaved:hostPath);
   await assert.rejects(file('export',{path}),/already exists/i);
   await file('export',{path,overwrite:true});
   const invalid=join(bridgeDir,'broken.tabletop');
   await writeFile(invalid,'broken');
   await assert.rejects(call('desk_import',{path:invalid}));
   assert.equal((await call('desk_connections')).desks.length,1);
   const imported=await call('desk_import',{path});
   assert.notEqual(imported.deskId,deskId);
   assert.equal(imported.unsaved,true);assert.equal(await dirty(),true);
   assert.equal(await status(),unsaved);
   assert.equal((await call('desk_connections')).desks.length,2);
   assert.equal((await call('desk_get',{deskId:imported.deskId,id:'text'})).text,'テスト');
   await assert.rejects(file('export',{path,overwrite:true}),/not active/);
   if(lan){
     // Two unique embedded images make an uncompressed archive > 16 MiB.
     const large=new Desk();
     for(const letter of ['a','b']){
       const content=svg.replace('</svg>','<!--'+letter.repeat(8_450_000)+'--></svg>');
       const src='data:image/svg+xml;base64,'+Buffer.from(content).toString('base64');
       large.execute({operations:[{kind:'add',object:{id:letter,type:'svg',src}}]});
     }
     const original=await encodeDeskFile(large);
     assert.ok(original.byteLength>16*1024*1024);
     const big=join(bridgeDir,'large.tabletop'),copy=join(bridgeDir,'copy.tabletop');
     await writeFile(big,original);
     const opened=await call('desk_import',{path:big});
     assert.equal(opened.count,2);
     await call('desk_export',{path:copy,deskId:opened.deskId});
     const roundtrip=await decodeDeskFile(await readFile(copy));
     assert.deepEqual(roundtrip.objects.map(o=>o.src===large.get(o.id).src),[true,true]);
     assert.deepEqual(await readdir(appDir),[]);
   }else{
     // Dispatch a human action between the real native commit and delivery
     // of its result, without mocking file IO or relying on a timing delay.
     const onCommit=(selector:string)=>app.js(`
       const core=window.__TAURI__.core,selector=arguments[0];
       window.__TAURI__.core={...core,async invoke(command,...args){
         const result=await core.invoke(command,...args);
         if(command==='desktop_file_io'&&args[0]?.operation?.action==='commit'){
           window.__TAURI__.core=core;
           document.querySelector(selector).click();
         }
         return result;
       }};
       return true;
     `,[selector]);
     const recent=():Promise<{path:string;name:string}[]>=>app.js("return window.__TAURI__.core.invoke('desktop_config').then(c=>c.recent)");
     const rename=(name:string)=>call('desk_execute',{deskId:imported.deskId,operations:[{kind:'desk_rename',name}]});
     const save=(path:string)=>call('desk_save',{deskId:imported.deskId,path});
     const first=join(appDir,'first.tabletop'),second=join(appDir,'second.tabletop');
     await rename('Saved A');
     await onCommit('#desk-tab-new');
     assert.equal((await save(first)).browserSavedState,'updated');
     assert.equal(await status(),unsaved);
     await app.click('#desk-tab-'+imported.sessionId);
     assert.equal(await status(),first);
     assert.equal(await dirty(),false);

     await rename('Saved B');
     await onCommit('#undo');
     assert.equal((await save(second)).browserSavedState,'unchanged');
     assert.equal(await dirty(),true);
     assert.equal((await decodeDeskFile(await readFile(second))).settings.name,'Saved B');
     const paths=[first,second];
     // Both recent entries must use the original desk's name at save time.
     assert.equal(await status(),second);
     await until(async()=> (await recent()).some(e=>e.path===second));
     const history=(await recent()).filter(e=>paths.includes(e.path)).map(e=>[e.path,e.name]);
     assert.deepEqual(history,[[second,'Saved B'],[first,'Saved A']]);
     await app.click('#save-desk');await until(async()=>!await dirty());
     assert.equal((await decodeDeskFile(await readFile(second))).settings.name,'Saved A');
   }
   assert.deepEqual((await readdir(bridgeDir)).filter(f=>f.endsWith('.tmp')),[]);
 }finally{await client.close();await app.stop();}
});
