import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserConnection} from '../src/pairing-client';
import {randomHex,signPair} from '../src/pairing-protocol';

for(const handoff of [false,true])for(const mode of ['upload','pending','local-file'] as const)test(`browser rejects ${handoff?'handoff':'release'} while ${mode} is active before server sees it`,async()=>{
 const original=globalThis.WebSocket;
 class Socket{
  static OPEN=1;readyState=1;sent:any[]=[];onopen?:()=>void;onmessage?:(event:{data:string})=>void;onclose?:()=>void;
  constructor(_url:string){socket=this;}
  send(data:string|Uint8Array){if(typeof data==='string')this.sent.push(JSON.parse(data));}
  close(){this.readyState=3;}
  receive(value:unknown){this.onmessage?.({data:JSON.stringify(value)});}
 }
 let socket!:Socket,localBusy=mode==='local-file';
 Object.defineProperty(globalThis,'WebSocket',{value:Socket,configurable:true,writable:true});
 const browser=new BrowserConnection({status(){},disconnected(){},fileBusy:()=>localBusy});
 const flush=async(check:()=>boolean)=>{for(let n=0;n<10000;n++){if(check())return;await new Promise<void>(resolve=>setImmediate(resolve));}throw Error('response missing');};
 let pending:Promise<any>|undefined,settled:Promise<any>|undefined;
 try{
  browser.connect('token','1234',()=>{});socket.onopen!();const hello=socket.sent[0];
  const pair={pairId:crypto.randomUUID(),token:randomHex(),secret:randomHex()},nonce=randomHex();
  socket.receive({type:'challenge',nonce,pairing:pair,proof:await signPair(pair,'server',hello.nonce,nonce)});
  await flush(()=>socket.sent.some(m=>m.type==='proof'));
  socket.receive({type:'ready',proof:await signPair(pair,'ready',hello.nonce,nonce)});await flush(()=>browser.hasPairing());
  socket.receive({type:'file_ready',binaryTransfer:1});await flush(()=>(browser as any).fileReady);
  if(mode!=='local-file'){
   pending=browser.fileRequest(mode==='upload'?{method:'save',archiveDataUrl:'data:application/octet-stream;base64,AQID'}:{method:'load'});
   settled=pending.then(()=>({ok:true}),()=>({ok:false}));
  }
  if(handoff)browser.requestHandoff();
  socket.receive({type:'release',id:'attempt',...(handoff?{handoffUrl:'http://127.0.0.1:5678/'}:{})});
  await flush(()=>socket.sent.some(m=>m.type==='release_rejected'&&m.id==='attempt'));
  assert.equal(browser.hasPairing(),true);assert.equal(socket.readyState,1);assert.ok(!socket.sent.some(m=>m.type==='release_ack'));
  if(mode==='upload'){
   const begin=socket.sent.find(m=>m.type==='binary_begin');assert.ok(begin);
   socket.receive({type:'binary_cancel',id:begin.id,error:'test cleanup'});await settled;
  }else if(mode==='pending'){
   const request=socket.sent.find(m=>m.type==='file_request');socket.receive({type:'file_result',id:request.id,result:null});await settled;
  }
  localBusy=false;socket.receive({type:'release',id:'after',...(handoff?{handoffUrl:'http://127.0.0.1:5678/'}:{})});
  await flush(()=>socket.sent.some(m=>m.type==='release_ack'&&m.id==='after'));assert.equal(browser.hasPairing(),false);
 }finally{(browser as any).clearFiles();await settled;Object.defineProperty(globalThis,'WebSocket',{value:original,configurable:true,writable:true});}
});
