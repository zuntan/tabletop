import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {desktopConnections,desktopRequestFactory} from '../src/desktop-connection';

test('Linux native card field uses engine Undo/Redo without consuming composition or canvas history',{
 timeout:60_000,skip:!process.env.TABLETOP_INPUT_UNDO_STATE,
},async()=>{
 const state=JSON.parse(await readFile(process.env.TABLETOP_INPUT_UNDO_STATE!,'utf8'));
 async function wd(path:string,body:unknown):Promise<any>{
  const r=await fetch(state.url+`/session/${state.session}`+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const v=(await r.json()).value;if(!r.ok)throw Error(JSON.stringify(v));return v;
 }
 const js=(script:string,args:unknown[]=[])=>wd('/execute/sync',{script,args});
 const keys=async(actions:unknown[])=>{await wd('/actions',{actions:[{type:'key',id:'keyboard',actions}]});await fetch(state.url+`/session/${state.session}/actions`,{method:'DELETE'});};
 const shortcut=(key:string,shift=false)=>keys([{type:'keyDown',value:'\uE009'},...(shift?[{type:'keyDown',value:'\uE008'}]:[]),{type:'keyDown',value:key},{type:'keyUp',value:key},...(shift?[{type:'keyUp',value:'\uE008'}]:[]),{type:'keyUp',value:'\uE009'}]);
 const connection=(await desktopConnections(state.connection)).desks[0];assert.ok(connection);
 const request=desktopRequestFactory(state.connection)(connection.deskId),before:any=await request({method:'summary'});
 assert.equal(before.count,0,'Use an empty disposable app');
 const id='undo-regression',original='Original';
 await request({method:'execute',expectedRevision:before.revision,snap:'exact',operations:[{kind:'add',object:{id,type:'text',x:100,y:100,width:600,height:320,text:original,fill:'#eff6ff'}}]});
 await request({method:'camera_move',center:{x:400,y:260},zoom:.9,durationMs:0});
 await wd('/execute/async',{script:'const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));',args:[]});
 await js(`const r=document.querySelector('[data-id="undo-regression"]').getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;document.elementFromPoint(x,y).dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:x,clientY:y}));return true;`);
 // Seed the real WebView editing history via its editing command. Raw WebDriver
 // text insertion was unreliable on this Wayland backend; this is not an IME test.
 assert.equal(await js(`const e=document.querySelector('[data-inline-text]');e.focus();e.setSelectionRange(e.value.length,e.value.length);return document.execCommand('insertText',false,' abc');`),true);
 const value=()=>js('return document.querySelector("[data-inline-text]").value');
 assert.equal(await value(),original+' abc');
 await shortcut('z');assert.equal(await value(),original);
 await shortcut('z',true);assert.equal(await value(),original+' abc');
 await shortcut('z');await shortcut('y');assert.equal(await value(),original+' abc');
 // Copy must not make the preceding editing history unusable.
 await js('const e=document.querySelector("[data-inline-text]");e.select();return true;');
 await shortcut('c');await shortcut('z');assert.equal(await value(),original);
 await shortcut('y');assert.equal(await value(),original+' abc');
 const composing=await js(`const e=document.querySelector('[data-inline-text]');const result=[];
 const dispatch=init=>{const k=new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true,...init});e.dispatchEvent(k);return {prevented:k.defaultPrevented,value:e.value};};
 result.push(dispatch({isComposing:true}));
 e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));result.push(dispatch({}));e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
 e.readOnly=true;result.push(dispatch({}));e.readOnly=false;result.push(dispatch({altKey:true}));
 return result;`);
 for(const item of composing)assert.deepEqual(item,{prevented:false,value:original+' abc'});
 await shortcut('z');assert.equal(await value(),original);await shortcut('y');
 await keys([{type:'keyDown',value:'\uE00C'},{type:'keyUp',value:'\uE00C'}]);
 assert.equal((await request({method:'get',id}) as any).text,original,'Cancel leaves the card unchanged');
 const previous:any=await request({method:'get',id});
 await request({method:'execute',operations:[{kind:'update',id,patch:{fill:'#ff0000'}}]});
 await js('document.activeElement?.blur();return true;');
 await shortcut('z');assert.equal((await request({method:'get',id}) as any).fill,previous.fill,'Canvas Undo stays on the shared document history');
});
