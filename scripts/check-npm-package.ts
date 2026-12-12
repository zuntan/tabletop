import assert from 'node:assert/strict';
import {mkdtemp,readFile,mkdir,rm,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
// @ts-expect-error Maintainer verification modules are executable JavaScript.
import {verifyNpmPackage} from './verify-npm-package.mjs';
import {buildCommit} from './build-info.mjs';
import {chromium} from 'playwright';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

const exec=promisify(execFile),source=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const sourceRoot=fileURLToPath(new URL('../',import.meta.url));
const expectedCommit=buildCommit(sourceRoot);
assert.match(expectedCommit,/^[0-9a-f]{7,40}$/,'A known source/release commit is required');
const sourceLock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url),'utf8'));
const npm=process.env.npm_execpath;
assert.ok(npm,'Run through npm run check:npm -- [tarball]');
const archive=resolve(process.argv[2]??`release-artifacts/zuntan-tabletop-${source.version}.tgz`);
const root=await mkdtemp(join(tmpdir(),'tabletop-npm-install-')),output=resolve('tmp/npm-package-check');
await mkdir(output,{recursive:true});
const environment=Object.fromEntries(Object.entries(process.env).filter((pair):pair is [string,string]=>pair[1]!==undefined));
delete environment.NODE_PATH;delete environment.NODE_OPTIONS;delete environment.TABLETOP_TOKEN;
let serverLog='';
let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined,client:Client|undefined,transport:StdioClientTransport|undefined;
try{
  const archiveVerification=await verifyNpmPackage(sourceRoot,archive,npm,join(root,'reference-dependencies'),environment);
  await writeFile(join(output,'archive.json'),JSON.stringify(archiveVerification,null,2));
  const installed=await exec(process.execPath,[npm,'install','--prefix',root,'--ignore-scripts','--no-audit','--no-fund',archive],{env:environment,maxBuffer:4*1024*1024});
  await writeFile(join(output,'install.log'),installed.stdout+installed.stderr);
  const target=join(root,'node_modules/@zuntan/tabletop'),pkg=JSON.parse(await readFile(join(target,'package.json'),'utf8'));
  assert.equal(pkg.name,'@zuntan/tabletop');assert.equal(pkg.version,source.version);
  assert.equal(pkg.private,undefined);assert.equal(pkg.scripts,undefined);assert.equal(pkg.devDependencies,undefined);
  const versions=new Set(Object.entries(sourceLock.packages).map(([path,entry]:[string,any])=>`${path.split('node_modules/').at(-1)}@${entry.version}`));
  const installedLock=JSON.parse(await readFile(join(root,'package-lock.json'),'utf8'));
  for(const [path,entry] of Object.entries(installedLock.packages) as [string,any][]){
    if(!path||path==='node_modules/@zuntan/tabletop')continue;
    assert.ok(entry.inBundle,`Unexpected registry dependency: ${path}`);
    assert.ok(versions.has(`${path.split('node_modules/').at(-1)}@${entry.version}`),`Unreviewed dependency: ${path}@${entry.version}`);
  }
  const files=await readdir(target);for(const forbidden of ['src','tests','scripts','docs_devel','.codex'])assert.ok(!files.includes(forbidden),forbidden);
  assert.ok(files.includes('node_modules'),'Bundled runtime dependencies are required');
  for(const name of ['tsx','typescript','vite','playwright','mermaid']){
    await assert.rejects(readFile(join(root,'node_modules',name,'package.json')),{code:'ENOENT'});
    await assert.rejects(readFile(join(target,'node_modules',name,'package.json')),{code:'ENOENT'});
  }
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=(probe.address() as {port:number}).port;await new Promise<void>(r=>probe.close(()=>r()));
  const cwd=join(root,'empty-working-directory');await mkdir(cwd);
  const save=join(root,'saved desk.tabletop');
  // npm exec is the same execution path npx uses. The installed command must
  // start from an unrelated cwd without TypeScript loaders or source files.
  transport=new StdioClientTransport({command:process.execPath,args:[npm,'exec','--offline','--prefix',root,'--','tabletop-browser'],cwd,
    env:{...environment,TABLETOP_PORT:String(port),TABLETOP_SAVE_ROOT:join(root,'saves')},stderr:'pipe'});
  transport.stderr?.on('data',chunk=>{serverLog+=chunk.toString();});
  client=new Client({name:'npm-distribution-check',version:'1'});await client.connect(transport);
  assert.equal(client.getServerVersion()?.version,source.version);
  const tools=(await client.listTools()).tools;
  const call=async(name:string,args:Record<string,unknown>={})=>{
    const result=await client!.callTool({name,arguments:args});assert.notEqual(result.isError,true,JSON.stringify(result));
    return JSON.parse((result.content as {text:string}[])[0].text);
  };
  const help=await client.callTool({name:'desk_help',arguments:{topic:'wireloom'}});assert.notEqual(help.isError,true);assert.match(JSON.stringify(help),/Wireloom/i);
  const catalog=await call('desk_prop_list');const artwork=await call('desk_prop_get',{id:catalog.presets[0].id});assert.match(artwork.svg,/<svg/);
  await call('desk_pairing_open',{confirm:true});
  const info=await call('desk_connection_info');
  const chrome=process.env.TABLETOP_CHROME??(process.platform==='win32'?join(process.env.ProgramFiles??'C:\\Program Files','Google/Chrome/Application/chrome.exe'):'/usr/bin/google-chrome');
  browser=await chromium.launch({headless:true,executablePath:chrome});
  const page=await browser.newPage({viewport:{width:1400,height:1000},locale:'ja-JP'}),errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(info.url);await page.waitForFunction(()=>document.querySelector('#connection')?.classList.contains('connected'));
  const deskId=(await page.locator('#desk-id').textContent())!;
  await call('desk_execute',{deskId,snap:'exact',operations:[{kind:'add',object:{id:'npm-note',type:'text',text:'# npm配布の確認\n\n日本語・English\n\n- [x] save/load'}},{kind:'add',object:{id:'npm-artwork',type:'prop',src:'data:image/svg+xml;base64,'+Buffer.from(artwork.svg).toString('base64'),x:500,y:0,width:300,height:200}}]});
  await call('desk_save',{deskId,path:save});
  await call('desk_execute',{deskId,operations:[{kind:'update',id:'npm-note',patch:{text:'changed'}}]});
  const before=await call('desk_summary',{deskId});
  await call('desk_load',{deskId,path:save,confirm:true,expectedSessionId:before.sessionId,expectedRevision:before.revision});
  assert.match((await call('desk_get',{deskId,id:'npm-note'})).text,/日本語・English/);
  assert.equal((await call('desk_summary',{deskId})).count,2);
  assert.equal(await page.locator('#fit-controls button').count(),3);
  await page.locator('#desk-menu').click();await page.getByRole('button',{name:'Tabletopについて…'}).click();
  const version=await page.locator('a[href="https://github.com/zuntan/tabletop/releases"]').innerText();assert.equal(version,`Tabletop ${source.version} (${expectedCommit})`);
  assert.deepEqual(errors,[]);await page.screenshot({path:join(output,'installed.png')});
  console.log(JSON.stringify({package:pkg.name,version:pkg.version,toolCount:tools.length,about:version,
    runtimeDependencies:Object.keys(pkg.dependencies),archiveVerification,lockedDependencyIntegrity:true,sourceAndDevToolsAbsent:true,help:true,artwork:true,saveLoad:true,browserErrors:errors}));
}finally{
  await writeFile(join(output,'server.log'),serverLog);
  await browser?.close();await client?.close();await transport?.close();await rm(root,{recursive:true,force:true});
}
