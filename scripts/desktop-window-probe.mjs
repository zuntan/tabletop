import {readFile,writeFile,stat,mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const args=process.argv.slice(2),index=args.indexOf('--state');
if(index<0||!args.includes('--disposable-window'))throw Error('Requires --state FILE --disposable-window');
const path=args[index+1],info=await stat(path);
if(process.platform!=='win32'&&(info.mode&0o077||info.uid!==process.getuid()))throw Error('Private session file required');
const state=JSON.parse(await readFile(path,'utf8')),url=new URL(state.url);
if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('Loopback driver required');
async function wd(path,body,method=body===undefined?'GET':'POST'){
  const r=await fetch(state.url+`/session/${state.session}`+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const v=(await r.json()).value;if(!r.ok||v?.error)throw Error(JSON.stringify(v));return v;
}
const js=(script,args=[])=>wd('/execute/sync',{script,args});
async function asyncJs(script){return wd('/execute/async',{script:`const done=arguments[arguments.length-1];(async()=>{${script}})().then(done,e=>done({error:String(e)}));`,args:[]});}
async function until(fn){for(let i=0;i<40;i++){const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,50));}throw Error('Probe timed out');}
async function click(id){
  const p=await js('const r=document.getElementById(arguments[0]).getBoundingClientRect();return {x:Math.round((r.x+r.width/2)*devicePixelRatio),y:Math.round((r.y+r.height/2)*devicePixelRatio)}',[id]);
  await wd('/actions',{actions:[{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,...p},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
  // Closing succeeds on pointerup; the driver can no longer release actions in that window.
  if(id!=='probe-close')await wd('/actions',undefined,'DELETE');
}
assert.ok(await js('return document.documentElement.dataset.appMode==="desktop" && document.querySelector("#objects").children.length===0'),'Use an empty disposable app');
const main=await wd('/window'),switchTo=handle=>wd('/window',{handle});
const dir=await mkdtemp(join(tmpdir(),'tabletop-window-probe-'));
const readMain=()=>js('return {grid:document.querySelector("#grid-snap").getAttribute("aria-pressed")==="true",sidebar:!document.querySelector("#app").classList.contains("sidebar-hidden")}');
const initial=await readMain();
const opened=await asyncJs((await readFile(new URL('./desktop-tool-probe-bridge.js',import.meta.url),'utf8'))+'\nreturn await attachDesktopToolProbe();');assert.equal(opened.opened,true,JSON.stringify(opened));
const child=await until(async()=>((await wd('/window/handles')).find(h=>h!==main)));
await switchTo(child);
await until(()=>js('return document.querySelector("#result")?.textContent==="机と状態を共有しています"'));
await writeFile(join(dir,'palette.png'),Buffer.from(await wd('/screenshot'),'base64'));
const readChild=()=>js('return {grid:document.querySelector("#probe-grid").getAttribute("aria-pressed")==="true",sidebar:document.querySelector("#probe-sidebar").getAttribute("aria-pressed")==="true"}');
assert.deepEqual(await readChild(),initial);
await click('probe-grid');await switchTo(main);
await until(async()=>(await readMain()).grid!==initial.grid);
await switchTo(child);await until(async()=>(await readChild()).grid!==initial.grid);
await click('probe-sidebar');await switchTo(main);
await until(async()=>(await readMain()).sidebar!==initial.sidebar);
await writeFile(join(dir,'desk.png'),Buffer.from(await wd('/screenshot'),'base64'));
// A main-window change must also update the palette; no separate state copy.
await click('grid-snap');await switchTo(child);
await until(async()=>(await readChild()).grid===initial.grid);
await click('probe-close');
await until(async()=>(await wd('/window/handles')).length===1);await switchTo(main);
await wd('/actions',undefined,'DELETE');
assert.equal((await readMain()).sidebar,!initial.sidebar,'Closing the palette preserves shared state');
assert.equal((await asyncJs('await window.__TAURI__.core.invoke("desktop_probe_window");return true;')),true);
const reopened=await until(async()=>((await wd('/window/handles')).find(h=>h!==main)));
await switchTo(reopened);await until(()=>js('return document.querySelector("#result")?.textContent==="机と状態を共有しています"'));
assert.equal((await readChild()).sidebar,!initial.sidebar);
await click('probe-close');await until(async()=>(await wd('/window/handles')).length===1);await switchTo(main);
await wd('/actions',undefined,'DELETE');
await click('sidebar-toggle');assert.deepEqual(await readMain(),initial);
console.log(JSON.stringify({artifacts:dir,sharedStateBothDirections:'passed',closeReopen:'passed',originalStateRestored:true,mainWindow:main}));
