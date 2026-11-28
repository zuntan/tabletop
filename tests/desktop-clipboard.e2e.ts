import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {desktopConnections,desktopRequestFactory} from '../src/desktop-connection';

// An external Wayland application owns the clipboard. Never accept a resolved
// WebView write promise alone as proof that an image reached the OS clipboard.
test('external OS PNG reaches native canvas through Ctrl+V and the paste button, with pixel and Undo checks',{
 timeout:60_000,skip:process.platform!=='linux'||!process.env.TABLETOP_CLIPBOARD_STATE,
},async()=>{
 const state=JSON.parse(await readFile(process.env.TABLETOP_CLIPBOARD_STATE!,'utf8'));
 const png=await readFile(process.env.TABLETOP_CLIPBOARD_PNG??new URL('./fixtures/clipboard-two-colors.png',import.meta.url));
 async function wd(path:string,body:unknown):Promise<any>{
  const r=await fetch(state.url+`/session/${state.session}`+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const v=(await r.json()).value;if(!r.ok)throw Error(JSON.stringify(v));return v;
 }
 const js=(script:string,args:unknown[]=[])=>wd('/execute/sync',{script,args});
 const connection=(await desktopConnections(state.connection)).desks[0];assert.ok(connection);
 const request=desktopRequestFactory(state.connection)(connection.deskId),before:any=await request({method:'summary'});
 assert.equal(before.count,0,'Use an empty disposable app');
 const copy=()=>{
  // wl-copy forks a clipboard owner; do not wait on pipes inherited by its daemon.
  execFileSync('wl-copy',['--type','image/png'],{input:png,stdio:['pipe','ignore','ignore'],timeout:10_000});
  assert.deepEqual(execFileSync('wl-paste',['--no-newline','--type','image/png'],{timeout:10_000}),png,'Check the actual OS bytes before pasting');
 };
 async function images(){return js('return document.querySelectorAll("#objects image").length');}
 async function waitImages(count:number){for(let i=0;i<40;i++){if(await images()===count)return;await new Promise(r=>setTimeout(r,50));}assert.fail(await js('return document.querySelector("#message").textContent'));}
 const shortcut=async(key:string)=>{
  await wd('/actions',{actions:[{type:'key',id:'keyboard',actions:[{type:'keyDown',value:'\uE009'},{type:'keyDown',value:key},{type:'keyUp',value:key},{type:'keyUp',value:'\uE009'}]}]});
  await fetch(state.url+`/session/${state.session}/actions`,{method:'DELETE'});
 };
 const pixels=async()=>wd('/execute/async',{script:`const done=arguments[arguments.length-1];(async()=>{const node=document.querySelector('#objects image'),image=new Image();image.src=node.getAttribute('href')??node.getAttributeNS('http://www.w3.org/1999/xlink','href');await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const x=c.getContext('2d');x.drawImage(image,0,0);return {width:image.width,height:image.height,left:[...x.getImageData(12,16,1,1).data],right:[...x.getImageData(36,16,1,1).data]};})().then(done,e=>done({error:String(e)}));`,args:[]});
 const expected={width:48,height:32,left:[211,41,113,255],right:[42,182,116,255]};
 copy();await js('document.activeElement?.blur();return true;');await shortcut('v');await waitImages(1);
 assert.deepEqual(await pixels(),expected);
 await shortcut('z');await waitImages(0);
 copy();const p=await js('const r=document.querySelector("#clipboard").getBoundingClientRect();return {x:Math.round((r.x+r.width/2)*devicePixelRatio),y:Math.round((r.y+r.height/2)*devicePixelRatio)}');
 await wd('/actions',{actions:[{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,...p},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
 await fetch(state.url+`/session/${state.session}/actions`,{method:'DELETE'});await waitImages(1);
 assert.deepEqual(await pixels(),expected);
 const text='External '+randomUUID()+' 日本語';
 execFileSync('wl-copy',['--type','text/plain;charset=utf-8'],{input:text,stdio:['pipe','ignore','ignore'],timeout:10_000});
 assert.equal(execFileSync('wl-paste',['--no-newline'],{timeout:10_000}).toString(),text);
 await js('document.querySelector("[data-add=text]").click();return true;');await shortcut('v');
 let textPasted=false;
 for(let i=0;i<40;i++){textPasted=await js('return document.querySelector("[data-inline-text]").value===arguments[0]',[text]);if(textPasted)break;await new Promise(r=>setTimeout(r,50));}
 assert.equal(textPasted,true,'External text reaches the actual card field');
 await shortcut('z');assert.equal(await js('return document.querySelector("[data-inline-text]").value'),'');
 await shortcut('y');assert.equal(await js('return document.querySelector("[data-inline-text]").value'),text);
 // An independent sentinel makes this an actual OS-copy observation, not a stale-data pass.
 execFileSync('wl-copy',['--type','text/plain;charset=utf-8'],{input:'different clipboard sentinel',stdio:['pipe','ignore','ignore'],timeout:10_000});
 await js('document.querySelector("[data-inline-text]").select();return true;');await shortcut('c');
 await new Promise(r=>setTimeout(r,200));
 const textCopyToOs=execFileSync('wl-paste',['--no-newline'],{timeout:10_000}).toString()===text;
 assert.equal(textCopyToOs,true,'Selected card text replaces an independent OS clipboard sentinel');
 // Async paste must not replace a draft if the user types while reading the OS clipboard.
 const race=await wd('/execute/async',{script:`const done=arguments[arguments.length-1];(async()=>{const e=document.querySelector('[data-inline-text]');e.setSelectionRange(e.value.length,e.value.length);const before=e.value,read=navigator.clipboard.readText;let resolve;try{navigator.clipboard.readText=()=>new Promise(r=>resolve=r);e.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()}));document.execCommand('insertText',false,' later');resolve('stale clipboard');await Promise.resolve();return e.value===before+' later';}finally{navigator.clipboard.readText=read;}})().then(done,e=>done({error:String(e)}));`,args:[]});
 assert.equal(race,true,'Delayed paste preserves a newer input draft');
 await wd('/actions',{actions:[{type:'key',id:'keyboard',actions:[{type:'keyDown',value:'\uE00C'},{type:'keyUp',value:'\uE00C'}]}]});
 await fetch(state.url+`/session/${state.session}/actions`,{method:'DELETE'});
 const dir=await mkdtemp(join(tmpdir(),'tabletop-external-clipboard-'));
 const r=await fetch(state.url+`/session/${state.session}/screenshot`);
 await writeFile(join(dir,'screen.png'),Buffer.from((await r.json()).value,'base64'));
 console.log(JSON.stringify({artifacts:dir,externalClipboardBytes:'matched',keyboardPaste:'passed',buttonPaste:'passed',pixels:'matched',undo:'passed',fieldTextPaste:'passed',fieldUndoRedo:'passed',newerDraftPreserved:'passed',textCopyToOs}));
});
