import {readFile,writeFile,mkdtemp,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {desktopConnections,desktopRequestFactory} from '../src/desktop-connection';
const args=process.argv.slice(2),index=args.indexOf('--state');
if(index<0||!args.includes('--disposable-window'))throw Error('Requires --state FILE --disposable-window');
const file=args[index+1],info=await stat(file);
if(process.platform!=='win32'&&(info.mode&0o077||info.uid!==process.getuid()))throw Error('Private session file required');
const state=JSON.parse(await readFile(file,'utf8')),url=new URL(state.url);
if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('Loopback driver required');
async function wd(path:string,body?:unknown,method=body===undefined?'GET':'POST'):Promise<any>{
  const r=await fetch(state.url+`/session/${state.session}`+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const v=(await r.json()).value;if(!r.ok)throw Error(JSON.stringify(v));return v;
}
const js=(script:string,args:unknown[]=[])=>wd('/execute/sync',{script,args});
const asyncJs=(script:string,args:unknown[]=[])=>wd('/execute/async',{script:`const done=arguments[arguments.length-1];(async()=>{${script}})().then(done,e=>done({error:String(e)}));`,args});
async function waitFor(script:string){for(let i=0;i<40;i++){const v=await js(script);if(v)return v;await new Promise(r=>setTimeout(r,50));}throw Error('Probe timed out');}
const keys=async(actions:unknown[])=>{await wd('/actions',{actions:[{type:'key',id:'keyboard',actions}]});await wd('/actions',undefined,'DELETE');};
const shortcut=async(letter:string,shift=false)=>keys([{type:'keyDown',value:'\uE009'},...(shift?[{type:'keyDown',value:'\uE008'}]:[]),{type:'keyDown',value:letter},{type:'keyUp',value:letter},...(shift?[{type:'keyUp',value:'\uE008'}]:[]),{type:'keyUp',value:'\uE009'}]);
async function click(id:string){
 const p=await js('const r=document.getElementById(arguments[0]).getBoundingClientRect();return {x:Math.round((r.x+r.width/2)*devicePixelRatio),y:Math.round((r.y+r.height/2)*devicePixelRatio)}',[id]);
 await wd('/actions',{actions:[{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,...p},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});await wd('/actions',undefined,'DELETE');
}
const connection=(await desktopConnections(state.connection)).desks[0];if(!connection)throw Error('No native app');
const request=desktopRequestFactory(state.connection)(connection.deskId);
const before:any=await request({method:'summary'});if(before.count!==0)throw Error('Use an empty disposable app');
const id='card-input-probe',original='Card input test',sample='typed-'+randomUUID();
await request({method:'execute',expectedRevision:before.revision,snap:'exact',operations:[{kind:'add',object:{id,type:'text',x:100,y:100,width:600,height:360,fontSize:28,padding:24,text:original,fill:'#eff6ff',fillOpacity:1}}]});
await request({method:'camera_move',center:{x:400,y:280},zoom:.9,durationMs:0});
await asyncJs('await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return true;');
await js(`const c=document.querySelector('[data-id="card-input-probe"]');const r=c.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;document.elementFromPoint(x,y).dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:x,clientY:y}));return true;`);
await waitFor('return !!document.querySelector("[data-inline-text]")');
await js(`window.cardInputEvents=[];document.querySelector('[data-inline-text]').addEventListener('beforeinput',e=>window.cardInputEvents.push({type:e.inputType,trusted:e.isTrusted}));return true;`);
await keys([...sample].flatMap(value=>[{type:'keyDown',value},{type:'keyUp',value}]));
const typed=await js('return document.querySelector("[data-inline-text]").value===arguments[0]',[sample]);
await shortcut('a');await shortcut('c');await shortcut('z');
const undo=await js('const v=document.querySelector("[data-inline-text]").value;return {changed:v!==arguments[0],restoredOriginal:v===arguments[1],events:window.cardInputEvents.filter(e=>e.type==="historyUndo")}',[sample,original]);
await shortcut('z',true);
const redo=await js('return document.querySelector("[data-inline-text]").value===arguments[0]',[sample]);
await shortcut('a');await shortcut('c');
await keys([{type:'keyDown',value:'\uE003'},{type:'keyUp',value:'\uE003'}]);await shortcut('v');
const textPaste=await js('return document.querySelector("[data-inline-text]").value===arguments[0]',[sample]);
await keys([{type:'keyDown',value:'\uE00C'},{type:'keyUp',value:'\uE00C'}]);
// A fresh randomized image prevents a stale clipboard from producing a false pass.
const color=[...randomUUID().replaceAll('-','').slice(0,6).matchAll(/../g)].map(v=>parseInt(v[0],16));
await asyncJs(`
 const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d');x.fillStyle='rgb('+arguments[0].join(',')+')';x.fillRect(0,0,32,32);const blob=await new Promise(r=>c.toBlob(r,'image/png'));
 const panel=document.createElement('div');panel.id='clipboard-probe-panel';panel.style.cssText='position:fixed;top:220px;left:30px;z-index:99999;padding:16px;background:white;border:1px solid gray';
 for(const [id,label]of [['native-probe-write','PNG write'],['native-probe-read','PNG read']]){const b=document.createElement('button');b.id=id;b.textContent=label;panel.append(b);}document.body.append(panel);
 window.clipboardProbe={};
 document.querySelector('#native-probe-write').onclick=()=>{navigator.clipboard.write([new ClipboardItem({'image/png':blob})]).then(()=>window.clipboardProbe.write={ok:true},e=>window.clipboardProbe.write={ok:false,error:String(e)});};
 document.querySelector('#native-probe-read').onclick=()=>{(async()=>{const items=await navigator.clipboard.read();const types=items.flatMap(i=>i.types);const item=items.find(i=>i.types.includes('image/png'));if(!item)return {types,hasPng:false};const b=await item.getType('image/png'),image=new Image();image.src=URL.createObjectURL(b);await image.decode();const p=document.createElement('canvas');p.width=p.height=32;const ctx=p.getContext('2d');ctx.drawImage(image,0,0);const actual=[...ctx.getImageData(16,16,1,1).data].slice(0,3);URL.revokeObjectURL(image.src);return {types,hasPng:true,pixelsMatch:actual.every((v,i)=>v===arguments[0][i]),size:b.size};})().then(v=>window.clipboardProbe.read=v,e=>window.clipboardProbe.read={error:String(e)});};
 window.probePaste=[];window.addEventListener('paste',e=>window.probePaste.push({trusted:e.isTrusted,types:[...e.clipboardData.types],files:[...e.clipboardData.files].map(f=>({type:f.type,size:f.size}))}),true);return true;
`,[color]);
await click('native-probe-write');const write=await waitFor('return window.clipboardProbe.write');
await click('native-probe-read');const read=await waitFor('return window.clipboardProbe.read');
await js('document.querySelector("#clipboard-probe-panel").remove();document.activeElement?.blur();return true;');
await shortcut('v');
await asyncJs('await new Promise(r=>setTimeout(r,400));return true;');
const keyboardPaste=await js('return window.probePaste');
const countImages=()=>js('return [...document.querySelectorAll("#objects > [data-id]")].filter(e=>e.querySelector("image")).length');
const beforeButton=await countImages();await click('clipboard');
await asyncJs('await new Promise(r=>setTimeout(r,400));return true;');
const afterButton=await countImages();
const dir=await mkdtemp(join(tmpdir(),'tabletop-card-input-probe-'));
const report={typed,copyThenUndo:{status:typed?'observed':'inconclusive: typing baseline did not match',...undo},redo,textClipboardRoundTrip:{status:typed?'observed':'inconclusive: typing baseline did not match',matched:textPaste},imageWrite:write,imageRead:read,keyboardPaste,imageCountAfterKeyboard:beforeButton,imageCountAfterButton:afterButton,realImeTest:false};
await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2),{mode:0o600});
await writeFile(join(dir,'screen.png'),Buffer.from(await wd('/screenshot'),'base64'));
console.log(JSON.stringify({artifacts:dir,...report}));
