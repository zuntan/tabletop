import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {WebSocket} from 'ws';
import {DeskConnection,DeskConnections} from '../src/desk-connections';
import type {Pairing} from '../src/pairing-protocol';

class Peer extends EventEmitter {
 readyState:number=WebSocket.OPEN;
 sent:{id?:string;request?:unknown}[]=[];
 send(text:string,callback?:(error?:Error)=>void){this.sent.push(JSON.parse(text));callback?.();}
 close(){this.readyState=WebSocket.CLOSED;this.emit('close');}
 socket(){return this as unknown as WebSocket;}
 reply(result:unknown){const id=[...this.sent].reverse().find(m=>m.id)?.id;assert.ok(id);this.emit('message',Buffer.from(JSON.stringify({id,result})));}
}
const pairing=():Pairing=>({pairId:crypto.randomUUID(),token:'a'.repeat(64),secret:'b'.repeat(64)});
const connection=()=>new DeskConnection(()=>false,async()=>{});

test('a bound multi-step request cannot continue on a reconnected socket or affect another desk',async()=>{
 const a=connection(),b=connection(),old=new Peer(),other=new Peer(),replacement=new Peer();
 a.attach(old.socket());b.attach(other.socket());a.binaryCapable=b.binaryCapable=true;
 try{
  const bound=a.bind(),pending=bound({method:'summary'}),unaffected=b.bind()({method:'summary'});
  const rejected=assert.rejects(pending,/disconnected/);old.close();await rejected;
  a.attach(replacement.socket());a.binaryCapable=true;
  await assert.rejects(bound({method:'settings'}),/connection changed/);assert.equal(replacement.sent.length,0);
  const fresh=a.bind()({method:'summary'});old.emit('close');
  replacement.reply({name:'new socket'});other.reply({name:'other desk'});
  assert.deepEqual(await fresh,{name:'new socket'});assert.deepEqual(await unaffected,{name:'other desk'});
 }finally{replacement.close();other.close();}
});

test('restoring a disconnected endpoint leaves another connected pairing and pending request intact',async()=>{
 const registry=new DeskConnections(()=>false,async()=>{}),a=connection(),peer=new Peer();
 const first=pairing(),second=pairing();a.gate.restore(first);registry.entries.add(a);a.attach(peer.socket());a.binaryCapable=true;
 try{
  const pending=registry.bind(a.deskId!)({method:'summary'});
  const restored=registry.restore(second);assert.notEqual(restored.deskId,a.deskId);assert.equal(registry.connectedCount,1);
  assert.deepEqual(registry.info(a.deskId!),first);assert.deepEqual(registry.info(restored.deskId),second);
  assert.throws(()=>registry.bind(restored.deskId),/disconnected/);
  peer.reply({name:'still here'});assert.deepEqual(await pending,{name:'still here'});
  registry.open();assert.equal(a.connected,true);assert.deepEqual(registry.info(a.deskId!),first);
 }finally{registry.close();}
});

test('clipboard lookup only accepts the exact marker and rejects conflicting answers without caching',async()=>{
 const registry=new DeskConnections(()=>false,async()=>{}),target=connection(),source=connection(),unrelated=connection();
 const peers=[new Peer(),new Peer(),new Peer()];
 [target,source,unrelated].forEach((desk,i)=>{desk.gate.restore(pairing());desk.attach(peers[i].socket());desk.binaryCapable=true;registry.entries.add(desk);});
 const token=crypto.randomUUID();
 try{
  const {objectSchema}=await import('../src/model');const payload={token,objects:[objectSchema.parse({id:'a',type:'text',text:'copied'})],series:[]};
  let lookup=registry.lookupClipboard(target,token);assert.equal(peers[0].sent.length,0);peers[1].reply(payload);peers[2].reply(null);assert.deepEqual(await lookup,payload);
  lookup=registry.lookupClipboard(target,token);peers[1].reply({...payload,token:crypto.randomUUID()});peers[2].reply(null);assert.equal(await lookup,null);
  lookup=registry.lookupClipboard(target,token);peers[1].reply(payload);peers[2].reply(payload);assert.equal(await lookup,null);
  const disconnected=registry.lookupClipboard(target,token);peers[1].close();peers[2].close();assert.equal(await disconnected,null);assert.equal(source.pending.size,0);
  peers[1].close();peers[2].close();assert.equal(await registry.lookupClipboard(target,token),null);
 }finally{registry.close();}
});

test('metadata discovery is bounded and preserves responsive desks and cached names',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const registry=new DeskConnections(()=>false,async()=>{}),silent=connection(),live=connection(),a=new Peer(),b=new Peer();
 for(const [desk,peer] of [[silent,a],[live,b]] as const){desk.gate.restore(pairing());desk.attach(peer.socket());desk.binaryCapable=true;registry.entries.add(desk);}
 silent.metadata={name:'Cached name'};
 try{
  const result=registry.list();
  for(const message of b.sent){if(message.id)b.emit('message',Buffer.from(JSON.stringify({id:message.id,result:(message.request as {method:string}).method==='summary'?{name:'Live name',revision:5}:{background:{wallpaper:'none'}}})));}
  await new Promise<void>(resolve=>setImmediate(resolve));
  t.mock.timers.tick(3000);
  const list=await result;
  assert.equal(list.find(d=>d.deskId===silent.deskId)?.name,'Cached name');
  assert.equal(list.find(d=>d.deskId===live.deskId)?.name,'Live name');
  assert.equal(silent.pending.size,0);assert.equal(live.pending.size,0);
 }finally{registry.close();t.mock.timers.reset();}
});

test('clipboard lookup stops waiting for a silent source and removes its pending request',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const registry=new DeskConnections(()=>false,async()=>{}),target=connection(),source=connection(),a=new Peer(),b=new Peer();
 for(const [desk,peer] of [[target,a],[source,b]] as const){desk.gate.restore(pairing());desk.attach(peer.socket());desk.binaryCapable=true;registry.entries.add(desk);}
 try{
  const result=registry.lookupClipboard(target,crypto.randomUUID());assert.equal(source.pending.size,1);
  t.mock.timers.tick(30_000);assert.equal(await result,null);assert.equal(source.pending.size,0);
 }finally{registry.close();t.mock.timers.reset();}
});

test('clipboard idle deadline follows accepted binary receive progress instead of total duration',async t=>{
 const {packEnvelope,bytesDataUrl}=await import('../src/binary-envelope');
 const {sha256Hex}=await import('../src/portable-crypto');const {objectSchema}=await import('../src/model');
 t.mock.timers.enable({apis:['setTimeout']});
 const registry=new DeskConnections(()=>false,async()=>{}),target=connection(),source=connection(),a=new Peer(),b=new Peer();
 for(const [desk,peer] of [[target,a],[source,b]] as const){desk.gate.restore(pairing());desk.attach(peer.socket());desk.binaryCapable=true;registry.entries.add(desk);}
 const flushUntil=async(check:()=>boolean)=>{for(let n=0;n<10000;n++){if(check())return;await new Promise<void>(resolve=>setImmediate(resolve));}throw Error('Transfer acknowledgement missing');};
 try{
  const token=crypto.randomUUID(),result=registry.lookupClipboard(target,token),request=b.sent.at(-1)!;
  const payload={token,objects:[objectSchema.parse({id:'image',type:'image',src:bytesDataUrl(new Uint8Array(2_100_000),'image/png')})],series:[]};
  const bytes=packEnvelope({id:request.id,result:payload}),id=crypto.randomUUID();
  b.emit('message',Buffer.from(JSON.stringify({type:'binary_begin',id,size:bytes.length,hash:sha256Hex(bytes)})));
  await flushUntil(()=>b.sent.some((m:any)=>m.type==='binary_ack'&&m.sequence===-1));
  for(let offset=0,sequence=0;offset<bytes.length;offset+=1_000_000,sequence++){
   t.mock.timers.tick(20_000);assert.equal(source.pending.size,1);
   const chunk=bytes.subarray(offset,offset+1_000_000),frame=new Uint8Array(40+chunk.length);frame.set(new TextEncoder().encode(id));new DataView(frame.buffer).setUint32(36,sequence);frame.set(chunk,40);
   b.emit('message',Buffer.from(frame),true);await flushUntil(()=>b.sent.some((m:any)=>m.type==='binary_ack'&&m.sequence===sequence));
  }
  b.emit('message',Buffer.from(JSON.stringify({type:'binary_end',id})));
  assert.deepEqual(await result,payload);assert.equal(source.pending.size,0);
 }finally{registry.close();t.mock.timers.reset();}
});

test('a normal disconnect during a server file reply does not leave an unhandled fallback send',async()=>{
 const {bytesDataUrl}=await import('../src/binary-envelope');
 class ClosingPeer extends Peer{override send(text:string,callback?:(error?:Error)=>void){super.send(text,callback);if(JSON.parse(text).type==='binary_begin')this.close();}}
 const desk=connection(),peer=new ClosingPeer();desk.attach(peer.socket());desk.binaryCapable=true;
 (desk.files as any).browser=async()=>({archiveDataUrl:bytesDataUrl(new Uint8Array([1,2,3]))});
 peer.emit('message',Buffer.from(JSON.stringify({type:'file_request',id:'file',request:{method:'load'}})));
 await new Promise(resolve=>setTimeout(resolve,25));
 assert.equal(desk.connected,false);assert.equal(desk.fileBusy,false);assert.equal(desk.pending.size,0);
});

test('optional clipboard progress is sent only to browsers that advertise it',async()=>{
 for(const capable of [false,true]){
  const desk=new DeskConnection(()=>false,async()=>{},async(_desk,_token,progress)=>{progress?.();return null;}),peer=new Peer();
  try{
   desk.attach(peer.socket());peer.emit('message',Buffer.from(JSON.stringify({type:'capabilities',binaryTransfer:1,release:true,fileOperations:true,...(capable?{clipboardProgress:true}:{})})));
   await new Promise<void>(resolve=>setImmediate(resolve));
   peer.emit('message',Buffer.from(JSON.stringify({type:'file_request',id:'lookup',request:{method:'clipboard_lookup',token:crypto.randomUUID()}})));
   await new Promise<void>(resolve=>setImmediate(resolve));
   assert.equal(peer.sent.filter((m:any)=>m.type==='file_progress').length,capable?1:0);
   assert.ok(peer.sent.some((m:any)=>m.type==='file_result'&&m.id==='lookup'&&m.result===null));
  }finally{peer.close();}
 }
});

test('share reads time out without wedging open, close or later desk requests',async t=>{
 const {createServer}=await import('node:net'),{Desk,dispatch}=await import('../src/model');
 const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=(reservation.address() as {port:number}).port;await new Promise<void>(resolve=>reservation.close(()=>resolve()));
 const desk=connection(),peer=new Peer(),model=new Desk();let respond=false;
 const send=peer.send.bind(peer);peer.send=(text,callback)=>{send(text,callback);const message=JSON.parse(text);if(respond&&message.request)queueMicrotask(()=>peer.emit('message',Buffer.from(JSON.stringify({id:message.id,result:dispatch(model,message.request)}))));};
 desk.attach(peer.socket());desk.binaryCapable=true;t.mock.timers.enable({apis:['setTimeout']});
 const options={confirm:true as const,publicBaseUrl:'https://public.example.test',port};
 try{
  const first=desk.sharing.open(options),rejected=assert.rejects(first,/timed out/);t.mock.timers.tick(30_000);await rejected;assert.equal(desk.pending.size,0);
  respond=true;const opened=await desk.sharing.open(options);respond=false;
  const response=fetch(`http://127.0.0.1:${port}/share/${opened.shareId}`);
  for(let n=0;!desk.pending.size&&n<10000;n++)await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(desk.pending.size,1);const closed=desk.sharing.close();t.mock.timers.tick(30_000);
  assert.equal((await response).status,503);await closed;assert.equal(desk.pending.size,0);
  respond=true;assert.ok(await desk.sharing.open(options));await desk.sharing.close();
 }finally{await desk.sharing.close();peer.close();t.mock.timers.reset();}
});

test('correlated progress for another reply cannot renew a silent clipboard request',async t=>{
 const {packEnvelope}=await import('../src/binary-envelope'),{sha256Hex}=await import('../src/portable-crypto');
 t.mock.timers.enable({apis:['setTimeout']});
 const registry=new DeskConnections(()=>false,async()=>{}),target=connection(),source=connection(),a=new Peer(),b=new Peer();
 for(const [desk,peer] of [[target,a],[source,b]] as const){desk.gate.restore(pairing());desk.attach(peer.socket());desk.binaryCapable=true;registry.entries.add(desk);}
 const flush=async(check:()=>boolean)=>{for(let n=0;n<10000;n++){if(check())return;await new Promise<void>(resolve=>setImmediate(resolve));}throw Error('ack missing');};
 try{
  const result=registry.lookupClipboard(target,crypto.randomUUID()),id=crypto.randomUUID(),payload=packEnvelope({id:'another-reply',result:{ok:true}});
  b.emit('message',Buffer.from(JSON.stringify({type:'binary_begin',id,requestId:'another-reply',size:payload.length,hash:sha256Hex(payload)})));
  await flush(()=>b.sent.some((m:any)=>m.type==='binary_ack'&&m.sequence===-1));t.mock.timers.tick(20_000);
  const frame=new Uint8Array(40+payload.length);frame.set(new TextEncoder().encode(id));frame.set(payload,40);b.emit('message',Buffer.from(frame),true);
  await flush(()=>b.sent.some((m:any)=>m.type==='binary_ack'&&m.sequence===0));
  t.mock.timers.tick(10_000);assert.equal(await result,null);assert.equal(source.pending.size,0);
 }finally{registry.close();t.mock.timers.reset();}
});

test('legacy uncorrelated progress cannot extend a request beyond the capacity-based absolute bound',async t=>{
 const {TRANSFER_LEGACY_MAX_MS}=await import('../src/data-limits');t.mock.timers.enable({apis:['setTimeout']});
 const desk=connection(),peer=new Peer();desk.attach(peer.socket());desk.binaryCapable=true;
 try{
  const pending=desk.request({method:'clipboard_read',token:crypto.randomUUID()},desk.peer,false,30_000),rejected=assert.rejects(pending,/timed out/);
  let elapsed=0;while(elapsed<TRANSFER_LEGACY_MAX_MS){const step=Math.min(20_000,TRANSFER_LEGACY_MAX_MS-elapsed);t.mock.timers.tick(step);elapsed+=step;for(const state of desk.pending.values())state.renew?.(false);}
  await rejected;assert.equal(desk.pending.size,0);
 }finally{peer.close();t.mock.timers.reset();}
});


test('a socket closes its own transfer even after the registry clears the desk peer',async()=>{
 const {packEnvelope}=await import('../src/binary-envelope'),{sha256Hex}=await import('../src/portable-crypto');
 const desk=connection(),peer=new Peer();desk.attach(peer.socket());desk.binaryCapable=true;
 const bytes=packEnvelope({ok:true}),id=crypto.randomUUID(),transport=(desk as any).transport;
 try{
  peer.emit('message',Buffer.from(JSON.stringify({type:'binary_begin',id,size:bytes.length,hash:sha256Hex(bytes)})));
  for(let n=0;n<10000&&!transport.incoming;n++)await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(desk.transferBusy,true);const incoming=transport.incoming;assert.ok(incoming);
  desk.peer=null;peer.close();assert.equal(transport.closed,true);assert.equal(transport.incoming,undefined);
  await incoming.disposal;assert.equal(desk.transferBusy,false);
 }finally{peer.close();}
});
