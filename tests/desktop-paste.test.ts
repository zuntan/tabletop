import {test} from 'node:test';
import assert from 'node:assert/strict';
import {desktopPasteContent} from '../src/desktop-host';
import type {ClipboardContent} from '../src/clipboard';

test('desktop paste preserves part markers and event data, but recovers an external image omitted by WebKit',async()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');let reads=0;
 const content=(patch:Partial<ClipboardContent>={}):ClipboardContent=>({text:'',html:'',token:'',files:[],...patch});
 const setRead=(read:()=>Promise<unknown>)=>Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{read:async()=>{reads++;return read();}}}});
 try{
  setRead(async()=>{throw Error('not allowed');});
  const token='e2b45fb3-19a3-45bb-a68d-b6a9ac1739cb';
  for(const original of [content({token}),content({html:`<span data-tabletop-copy="${token}">card</span>`}),content({files:[new File(['test'],'event.png',{type:'image/png'})]})]){
   assert.equal(await desktopPasteContent(original),original);
  }
  assert.equal(reads,0,'Structured local copies must not be replaced by unrelated OS clipboard data');
  const text=content({text:'fallback text'});assert.equal(await desktopPasteContent(text),text);
  await assert.rejects(desktopPasteContent(content()),/not allowed/);
  setRead(async()=>[{types:['image/png'],getType:async()=>new Blob(['image bytes'],{type:'image/png'})}]);
  const image=await desktopPasteContent(content({text:'https://image.example/'}));
  assert.equal(image.files.length,1);assert.equal(image.files[0].type,'image/png');
  assert.equal(await image.files[0].text(),'image bytes');
  setRead(async()=>[{types:['text/plain'],getType:async()=>new Blob(['OS text'],{type:'text/plain'})}]);
  assert.equal((await desktopPasteContent(content())).text,'OS text');
  assert.equal(await desktopPasteContent(text),text,'Existing textual paste formatting remains the authoritative event data');
 }finally{if(previous)Object.defineProperty(globalThis,'navigator',previous);else Reflect.deleteProperty(globalThis,'navigator');}
});
