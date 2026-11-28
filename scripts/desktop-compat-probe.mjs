import {readFile,writeFile,stat,mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
// Destructive DOM isolation is allowed only in an explicitly disposable, empty window.
const args=process.argv.slice(2);
const option=name=>{const i=args.indexOf('--'+name);return i<0?undefined:args[i+1];};
const statePath=option('state');
if(!statePath||!args.includes('--disposable-window'))throw Error('Requires --state FILE --disposable-window; never target a working desk');
const info=await stat(statePath);
if(process.platform!=='win32'&&(info.mode&0o077||info.uid!==process.getuid()))throw Error('Session file must be private');
const state=JSON.parse(await readFile(statePath,'utf8'));
const url=new URL(state.url);
if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('Loopback driver required');
const prefix=join(await mkdtemp(join(tmpdir(),'tabletop-native-compat-')),'probe');
async function wd(path,body,method=body===undefined?'GET':'POST'){
 const r=await fetch(state.url+`/session/${state.session}`+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 const v=(await r.json()).value;if(!r.ok||v?.error)throw Error(JSON.stringify(v));return v;
}
const js=(script,args=[])=>wd('/execute/sync',{script,args});
const key=(type,value)=>({type,value});
const ctrl=letter=>[key('keyDown','\uE009'),key('keyDown',letter),key('keyUp',letter),key('keyUp','\uE009'),{type:'pause',duration:150}];
const keys=actions=>wd('/actions',{actions:[{type:'key',id:'keyboard',actions}]});
if(!await js('return document.documentElement.dataset.appMode==="desktop" && document.querySelector("#objects")?.children.length===0'))throw Error('Refusing to replace a nonempty or non-desktop window');
const report={};let apiSample='';
const png=(await readFile(new URL('../src-tauri/icons/icon.png',import.meta.url))).toString('base64');
const html='<style>body{margin:0;background:white;color:black;font:18px sans-serif}#probe{position:fixed;inset:0;background:white;z-index:2147483647;padding:40px}input,button{display:block;font:inherit;margin:16px;padding:8px}#last{position:fixed;left:50%;top:50%;background:#fee2e2;padding:20px}</style><div id="probe"><h2>追加検証専用（普段の机は別窓）</h2><input id="source" value="clipboard followup"><input id="target" value="old"><button id="copy-api">Clipboard API write</button><button id="image-api">PNG Clipboard API write</button><div id="last">Target</div></div>';
async function setup(isolate){
 await js(isolate?'document.open();document.write(arguments[0]);document.close();return true':'const d=document.createElement("div");d.id="followup-container";d.innerHTML=arguments[0];document.body.append(d);return true',[html]);
 apiSample='API-'+randomUUID();
 await js(`window.probeLog=[];window.pointerLog=[];window.apiResult=null;window.apiSample=arguments[1];
 for(const type of ['keydown','keyup','copy','paste','beforeinput','input'])document.addEventListener(type,e=>{
  const row={type,target:e.target.id,key:e.key,code:e.code,ctrl:e.ctrlKey,meta:e.metaKey,shift:e.shiftKey,trusted:e.isTrusted,prevented:e.defaultPrevented,types:e.clipboardData?[...e.clipboardData.types]:null};
  window.probeLog.push(row);queueMicrotask(()=>{row.prevented=e.defaultPrevented;row.start=e.target.selectionStart;row.end=e.target.selectionEnd;});
 },true);
 document.addEventListener('pointerdown',e=>window.pointerLog.push({x:e.clientX,y:e.clientY,target:e.target.id,trusted:e.isTrusted}),true);
 document.querySelector('#copy-api').onclick=()=>{navigator.clipboard.writeText(window.apiSample).then(()=>window.apiResult={ok:true},e=>window.apiResult={ok:false,error:String(e)});};
 const image=new Blob([Uint8Array.from(atob(arguments[0]),c=>c.charCodeAt(0))],{type:'image/png'});
 document.querySelector('#image-api').onclick=()=>{window.apiResult=null;navigator.clipboard.write([new ClipboardItem({'image/png':image})]).then(()=>window.apiResult={ok:true},e=>window.apiResult={ok:false,error:String(e)});};
 return true;`,[png,apiSample]);
}
async function clickAt(p,scale=1){await wd('/actions',{actions:[{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,x:Math.round(p.x*scale),y:Math.round(p.y*scale)},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});}
async function shortCopy(release){
 const expected='clipboard-'+randomUUID();
 await js(`document.querySelector('#source').value=arguments[0];document.querySelector('#source').focus();document.querySelector('#target').value='old';return true`,[expected]);
 await keys(ctrl('a'));const source=await js('const e=document.querySelector("#source");return [e.selectionStart,e.selectionEnd]');
 if(release)await wd('/actions',undefined,'DELETE');
 await keys(ctrl('c'));if(release)await wd('/actions',undefined,'DELETE');
 await js(`document.querySelector('#target').focus();return true`);
 await keys(ctrl('a'));const target=await js('const e=document.querySelector("#target");return [e.selectionStart,e.selectionEnd]');
 if(release)await wd('/actions',undefined,'DELETE');
 await keys(ctrl('v'));if(release)await wd('/actions',undefined,'DELETE');
 const pasted=await js('return document.querySelector("#target").value');
 return{source,target,matched:pasted===expected,pastedLength:pasted.length,expectedLength:expected.length};
}
for(const phase of ['app','isolated']){
 await setup(phase==='isolated');report[phase]={};
 report[phase].noRelease=await shortCopy(false);
 await wd('/actions',undefined,'DELETE');
 report[phase].release=await shortCopy(true);
 const el=(await wd('/element',{using:'css selector',value:'#source'}))['element-6066-11e4-a52e-4f735466cecf'];
 await wd(`/element/${el}/value`,{text:'\uE009a\uE000'});
 report[phase].sendKeysSelection=await js('const e=document.querySelector("#source");return [e.selectionStart,e.selectionEnd]');
 const dpr=await js('return devicePixelRatio');
 const p=await js('const r=document.querySelector("#copy-api").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}');
 await clickAt(p,dpr);
 for(let i=0;i<20&&!await js('return window.apiResult');i++)await new Promise(r=>setTimeout(r,50));
 report[phase].clipboardApi=await js('return window.apiResult');
 await js('document.querySelector("#target").focus();document.querySelector("#target").select();return true');
 await keys(ctrl('v'));
 const pasted=await js('return document.querySelector("#target").value');
 report[phase].apiPaste={matched:pasted===apiSample,length:pasted.length,expectedLength:apiSample.length};
 const imagePoint=await js('const r=document.querySelector("#image-api").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}');
 await clickAt(imagePoint,dpr);
 for(let i=0;i<20&&!await js('return window.apiResult');i++)await new Promise(r=>setTimeout(r,50));
 report[phase].imageWrite=await js('return window.apiResult');
 await js(`window.imagePaste=null;document.querySelector('#target').onpaste=e=>{window.imagePaste={types:[...e.clipboardData.types],files:[...e.clipboardData.files].map(f=>({type:f.type,size:f.size}))};e.preventDefault();};document.querySelector('#target').focus();return true`);
 await keys(ctrl('v'));
 report[phase].imagePaste=await js('return window.imagePaste');
 report[phase].log=await js('return window.probeLog');
 if(phase==='app')await js('document.querySelector("#followup-container").remove();return true');
}
report.coordinates=[];
for(const rect of [{width:1440,height:960},{width:1100,height:800}]){
 await wd('/window/rect',rect);
 const v=await js('return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio}');
 const cases=[];
 for(const ratio of [0.2,0.5,0.9])for(const scaled of [false,true]){
  const p={x:Math.round(v.width*ratio),y:Math.round(v.height*ratio)};
  await js('window.pointerLog=[];return true');
  try{await clickAt(p,scaled?v.dpr:1);cases.push({p,scaled,actual:await js('return window.pointerLog.at(-1)')});}catch(e){cases.push({p,scaled,error:String(e)});}
 }
 const e=(await wd('/element',{using:'css selector',value:'#last'}))['element-6066-11e4-a52e-4f735466cecf'];
 await js('window.pointerLog=[];return true');await wd(`/element/${e}/click`,{});
 const elementClick=await js('const r=document.querySelector("#last").getBoundingClientRect();return {expected:{x:r.x+r.width/2,y:r.y+r.height/2},actual:window.pointerLog.at(-1)}');
 report.coordinates.push({rect,v,cases,elementClick});
}
const markdownCss=await readFile(new URL('../src/markdown.css',import.meta.url),'utf8');
await js(`const style=document.createElement('style');style.textContent=arguments[0];document.head.append(style);
 const box=document.createElement('div');box.id='checkbox-comparison';box.style.cssText='position:fixed;left:40px;bottom:30px;z-index:2147483647;width:440px;background:#eff6ff;border:1px solid gray;padding:20px;font:24px sans-serif';
 box.innerHTML='<div class="markdown-text" style="height:auto"><ul><li class="task-list-item"><input class="task-list-checkbox" type="checkbox" checked style="display:inline-block;padding:6px">Current CSS</li><li class="task-list-item"><input class="task-list-checkbox" type="checkbox" checked style="display:inline-block;padding:0">Padding 0</li></ul></div><div>SVG background: <input id="svg-check" type="checkbox" checked style="display:inline-block;appearance:none;border:2px solid currentColor;margin:0;padding:0;width:24px;height:24px;background-size:contain;background-repeat:no-repeat"></div><svg xmlns="http://www.w3.org/2000/svg" width="400" height="140"><foreignObject width="400" height="140"><div xmlns="http://www.w3.org/1999/xhtml" class="markdown-text" style="font:24px sans-serif"><ul><li class="task-list-item"><input class="task-list-checkbox" type="checkbox" checked="checked" style="display:inline-block;padding:6px"/>SVG foreignObject</li><li class="task-list-item"><input class="task-list-checkbox" type="checkbox" checked="checked" style="display:inline-block;padding:0"/>SVG padding 0</li></ul></div></foreignObject></svg>';
 document.body.append(box);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 12 L10 18 L20 5" fill="none" stroke="black" stroke-width="3"/></svg>';
 document.querySelector('#svg-check').style.backgroundImage='url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';return true;`,[markdownCss]);
await writeFile(prefix+'-report.json',JSON.stringify(report,null,2),{mode:0o600});
await writeFile(prefix+'.png',Buffer.from(await wd('/screenshot'),'base64'));
console.log(JSON.stringify({artifacts:prefix,...report,app:{...report.app,log:'recorded'},isolated:{...report.isolated,log:'recorded'}}));
