import test from 'node:test';
import assert from 'node:assert/strict';
import {BinaryTransfer,memorySink} from '../src/binary-transfer';
import {packEnvelope,unpackEnvelope,bytesDataUrl,dataBytes} from '../src/binary-envelope';
import {temporaryTransferSink} from '../src/binary-transfer-node';
import {sha256Hex} from '../src/portable-crypto';
import {MAX_ASSET_BYTES,MAX_DESK_BYTES,MAX_MANIFEST_BYTES,MAX_WS_BYTES} from '../src/data-limits';

test('data URL fallback preserves every byte, accepts wrapped base64 and rejects malformed input', () => {
  const bytes = Uint8Array.from({length: 256}, (_, i) => i);
  const wrapped = bytesDataUrl(bytes, 'image/png').replace(/(.{64})/g, '$1\r\n ');
  assert.deepEqual(dataBytes(wrapped), bytes);
  assert.deepEqual(dataBytes('data:image/png;base64,'), new Uint8Array());
  assert.throws(() => dataBytes('data:image/png;base64,%%%'));
});

test('binary envelope removes base64 expansion, deduplicates and preserves metadata',()=>{
 const raw=new Uint8Array(2_000_000).fill(91),src=bytesDataUrl(raw,'image/png');
 const value={id:'result',result:{objects:[{src},{src}],base64:src.split(',')[1]}};
 const packed=packEnvelope(value);assert.ok(packed.length<4_001_000);assert.deepEqual(unpackEnvelope(packed),value);
 const corrupted=packed.slice();new DataView(corrupted.buffer).setUint32(0,MAX_MANIFEST_BYTES+1);assert.throws(()=>unpackEnvelope(corrupted));
 assert.throws(()=>packEnvelope({dataUrl:bytesDataUrl(new Uint8Array(MAX_ASSET_BYTES+1),'image/png')}),/10MB/);
});
test('stop-and-wait transfers a 25MB binary file both directions with bounded frames and disk sink',async()=>{
 let a!:BinaryTransfer,b!:BinaryTransfer;const receivedA:any[]=[],receivedB:any[]=[],frames:number[]=[];let outstanding=0;
 a=new BinaryTransfer(data=>{if(typeof data!=='string'){frames.push(data.length);outstanding++;assert.equal(outstanding,1);}queueMicrotask(()=>void b.receive(data));},v=>receivedA.push(v));
 b=new BinaryTransfer(data=>{if(typeof data==='string'&&JSON.parse(data).type==='binary_ack'&&JSON.parse(data).sequence>=0)outstanding--;queueMicrotask(()=>void a.receive(data));},v=>receivedB.push(v),temporaryTransferSink);
 try{const value={id:'file',result:{archiveDataUrl:bytesDataUrl(new Uint8Array(25_000_000).fill(3))}};await a.send(value);assert.deepEqual(receivedB,[value]);assert.ok(frames.length>=25);assert.ok(frames.every(n=>n<=1_000_040&&n<MAX_WS_BYTES));await b.send({id:'reply',result:{base64:bytesDataUrl(new Uint8Array(2_000_000).fill(8)).split(',')[1]}});assert.equal(dataBytes('data:application/pdf;base64,'+receivedA[0].result.base64).length,2_000_000);}finally{a.close();b.close();}
});
test('out-of-order chunks and checksum mismatch cancel and discard partial data',async()=>{
 const controls:any[]=[];let disposed=0,delivered=0;
 const receiver=new BinaryTransfer(v=>{assert.equal(typeof v,'string');controls.push(JSON.parse(v as string));},()=>delivered++,async()=>{const sink=await memorySink();return{...sink,async dispose(){disposed++;await sink.dispose();}};});
 const id=crypto.randomUUID(),payload=packEnvelope({ok:true});
 const begin=()=>receiver.receive(JSON.stringify({type:'binary_begin',id,size:payload.length,hash:'0'.repeat(64)}));
 const frame=(sequence:number)=>{const bytes=new Uint8Array(40+payload.length);bytes.set(new TextEncoder().encode(id));new DataView(bytes.buffer).setUint32(36,sequence);bytes.set(payload,40);return bytes;};
 try{await begin();await receiver.receive(frame(1));assert.equal(disposed,1);assert.equal(controls.at(-1).type,'binary_cancel');await begin();await receiver.receive(frame(0));await receiver.receive(JSON.stringify({type:'binary_end',id}));assert.equal(disposed,2);assert.equal(delivered,0);assert.match(controls.at(-1).error,/checksum/);}finally{receiver.close();}
});
test('idle timeouts and disconnect reject without replay; declared sizes are bounded',async()=>{
 let sent=0;const sender=new BinaryTransfer(()=>sent++,()=>{},memorySink,()=>{},20);
 await assert.rejects(sender.send({base64:bytesDataUrl(new Uint8Array(100)).split(',')[1]}),/no progress/);assert.equal(sent,2);sender.close();
 const controls:any[]=[];const receiver=new BinaryTransfer(v=>controls.push(JSON.parse(v as string)),()=>{});
 await receiver.receive(JSON.stringify({type:'binary_begin',id:crypto.randomUUID(),size:MAX_DESK_BYTES+MAX_MANIFEST_BYTES+5,hash:sha256Hex(new Uint8Array())}));assert.equal(controls[0].type,'binary_cancel');receiver.close();
});

test('disconnect during a chunk rejects and disposes receiver state',async()=>{
 let sender!:BinaryTransfer,receiver!:BinaryTransfer,disposed=0;
 sender=new BinaryTransfer(data=>{queueMicrotask(()=>{if(typeof data!=='string'){sender.close();receiver.close();}else void receiver.receive(data);});},()=>{});
 receiver=new BinaryTransfer(data=>queueMicrotask(()=>void sender.receive(data)),()=>{assert.fail('must not deliver partial data');},async()=>{const sink=await memorySink();return{...sink,async dispose(){disposed++;await sink.dispose();}};});
 await assert.rejects(sender.send({dataUrl:bytesDataUrl(new Uint8Array(2_000_000),'image/png')}),/Connection closed/);
 await new Promise(resolve=>setTimeout(resolve,0));assert.equal(disposed,1);receiver.close();
});

test('final verification is distinct from idle network time',async()=>{
 let sender!:BinaryTransfer,receiver!:BinaryTransfer;const delivered:any[]=[];
 sender=new BinaryTransfer(data=>queueMicrotask(()=>void receiver.receive(data)),()=>{},memorySink,()=>{},20);
 receiver=new BinaryTransfer(data=>queueMicrotask(()=>void sender.receive(data)),value=>delivered.push(value),async()=>{const sink=await memorySink();return{...sink,async finish(){await new Promise(resolve=>setTimeout(resolve,60));return sink.finish();}};},()=>{},20);
 try{await sender.send({dataUrl:bytesDataUrl(new Uint8Array(100),'image/png')});assert.equal(delivered.length,1);}finally{sender.close();receiver.close();}
});

test('disconnect during final verification never delivers the old connection payload',async()=>{
 let resume!:()=>void,entered!:()=>void;
 const paused=new Promise<void>(resolve=>resume=resolve),finishing=new Promise<void>(resolve=>entered=resolve);
 const controls:any[]=[],delivered:any[]=[];
 const payload=packEnvelope({id:'stale',request:{method:'summary'}}),id=crypto.randomUUID();
 const receiver=new BinaryTransfer(data=>controls.push(JSON.parse(data as string)),value=>delivered.push(value),async()=>{
  const sink=await memorySink();return{...sink,async finish(){const bytes=await sink.finish();entered();await paused;return bytes;}};
 });
 try{
  await receiver.receive(JSON.stringify({type:'binary_begin',id,size:payload.length,hash:sha256Hex(payload)}));
  const frame=new Uint8Array(40+payload.length);frame.set(new TextEncoder().encode(id));frame.set(payload,40);
  await receiver.receive(frame);
  const completion=receiver.receive(JSON.stringify({type:'binary_end',id}));await finishing;
  receiver.close();resume();await completion;
  assert.deepEqual(delivered,[]);
  assert.equal(controls.some(c=>c.type==='binary_ack'&&c.sequence===-2),false);
 }finally{resume();receiver.close();}
});

test('disconnect during sink disposal disposes once and never delivers',async()=>{
 let resume!:()=>void,entered!:()=>void,disposals=0;
 const paused=new Promise<void>(resolve=>resume=resolve),disposing=new Promise<void>(resolve=>entered=resolve);
 const payload=packEnvelope({ok:true}),id=crypto.randomUUID(),delivered:any[]=[];
 const receiver=new BinaryTransfer(()=>{},value=>delivered.push(value),async()=>{
  const sink=await memorySink();return{...sink,async dispose(){disposals++;entered();await paused;await sink.dispose();}};
 });
 try{
  await receiver.receive(JSON.stringify({type:'binary_begin',id,size:payload.length,hash:sha256Hex(payload)}));
  const frame=new Uint8Array(40+payload.length);frame.set(new TextEncoder().encode(id));frame.set(payload,40);await receiver.receive(frame);
  const completion=receiver.receive(JSON.stringify({type:'binary_end',id}));await disposing;receiver.close();resume();await completion;
  assert.equal(disposals,1);assert.deepEqual(delivered,[]);
 }finally{resume();receiver.close();}
});

test('binary-looking prose stays literal alongside real image attachments',async()=>{
 const prose=['data:image/png;base64,Y Q','data:image/png;base64,not a valid example!'];
 for(const text of prose){
  const value={request:{operations:[{kind:'add',object:{type:'text',text,mermaidSource:text,wireloomSource:text}},{kind:'add',object:{type:'image',src:bytesDataUrl(new Uint8Array([1,2,3]),'image/png')}}]}};
  assert.deepEqual(unpackEnvelope(packEnvelope(value)),value);
 }
 const controls:string[]=[],sender=new BinaryTransfer(data=>controls.push(data as string),()=>{});
 try{await sender.send({text:prose[1]});assert.deepEqual(JSON.parse(controls[0]),{text:prose[1]});}finally{sender.close();}
});

test('stalled final verification has its own deadline and releases the sender slot',async()=>{
 let sender!:BinaryTransfer,repeat:ReturnType<typeof setTimeout>|undefined;
 sender=new BinaryTransfer(data=>{
  if(typeof data!=='string'){
   const id=new TextDecoder().decode(data.subarray(0,36)),sequence=new DataView(data.buffer,data.byteOffset).getUint32(36);
   queueMicrotask(()=>void sender.receive(JSON.stringify({type:'binary_ack',id,sequence})));return;
  }
  const value=JSON.parse(data);
  if(value.type==='binary_begin')queueMicrotask(()=>void sender.receive(JSON.stringify({type:'binary_ack',id:value.id,sequence:-1})));
  if(value.type==='binary_end'){
   queueMicrotask(()=>void sender.receive(JSON.stringify({type:'binary_verifying',id:value.id})));
   repeat=setTimeout(()=>void sender.receive(JSON.stringify({type:'binary_verifying',id:value.id})),35);
  }
 },()=>{},memorySink,()=>{},10,50);
 try{
  const result=await Promise.race([sender.send({base64:'AQID'}).then(()=>'completed',e=>String(e.message)),new Promise<string>(resolve=>setTimeout(()=>resolve('unbounded'),180))]);
  assert.match(result,/verification.*timed out/i);
  await sender.send({ok:true});
  await assert.rejects(sender.send({base64:'BAUG'}),/verification.*timed out/i);
 }finally{clearTimeout(repeat);sender.close();}
});

for(const phase of ['finish','dispose'] as const)test(`bounded receive verification frees the queue when ${phase} stalls and never delivers late`,async()=>{
 let resume!:()=>void,entered!:()=>void;
 const paused=new Promise<void>(resolve=>resume=resolve),blocked=new Promise<void>(resolve=>entered=resolve);
 const payload=packEnvelope({id:'late',request:{method:'execute'}}),id=crypto.randomUUID(),delivered:any[]=[],controls:any[]=[];
 const receiver=new BinaryTransfer(data=>controls.push(JSON.parse(data as string)),value=>delivered.push(value),async()=>{
  const sink=await memorySink();return{...sink,async finish(){const bytes=await sink.finish();if(phase==='finish'){entered();await paused;}return bytes;},async dispose(){if(phase==='dispose'){entered();await paused;}await sink.dispose();}};
 },()=>{},10,30);
 try{
  await receiver.receive(JSON.stringify({type:'binary_begin',id,size:payload.length,hash:sha256Hex(payload)}));
  const frame=new Uint8Array(40+payload.length);frame.set(new TextEncoder().encode(id));frame.set(payload,40);await receiver.receive(frame);
  const completion=receiver.receive(JSON.stringify({type:'binary_end',id}));await blocked;
  assert.equal(await Promise.race([completion.then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),150))]),true);
  assert.ok(controls.some(c=>c.type==='binary_cancel'&&/verification.*timed out/i.test(c.error)));
  await receiver.receive(JSON.stringify({id:'next',ok:true}));assert.deepEqual(delivered,[{id:'next',ok:true}]);
  resume();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(delivered,[{id:'next',ok:true}]);
 }finally{resume();receiver.close();}
});

test('elapsed verification budget is enforced even before the timeout task can run',async t=>{
 for(const phase of ['finish','dispose']){
  let now=0;t.mock.method(performance,'now',()=>now);
  const payload=packEnvelope({id:'late'}),id=crypto.randomUUID(),delivered:any[]=[],controls:any[]=[];
  const receiver=new BinaryTransfer(data=>controls.push(JSON.parse(data as string)),value=>delivered.push(value),async()=>{
   const sink=await memorySink();return{...sink,async finish(){const bytes=await sink.finish();if(phase==='finish')now=51;return bytes;},async dispose(){if(phase==='dispose')now=51;await sink.dispose();}};
  },()=>{},10,50);
  try{
   await receiver.receive(JSON.stringify({type:'binary_begin',id,size:payload.length,hash:sha256Hex(payload)}));const frame=new Uint8Array(40+payload.length);frame.set(new TextEncoder().encode(id));frame.set(payload,40);await receiver.receive(frame);
   await receiver.receive(JSON.stringify({type:'binary_end',id}));assert.deepEqual(delivered,[]);assert.ok(controls.some(c=>c.type==='binary_cancel'));
  }finally{receiver.close();t.mock.restoreAll();}
 }
});

for(const phase of ['setup','write'] as const)for(const ending of ['timeout','close'] as const)test(`receive ${phase} ${ending} releases the queue and cleans late resources`,async()=>{
 let resume!:()=>void,entered!:()=>void,disposed=0;
 const paused=new Promise<void>(resolve=>resume=resolve),blocked=new Promise<void>(resolve=>entered=resolve);
 const payload=packEnvelope({ok:true}),id=crypto.randomUUID(),controls:any[]=[],delivered:any[]=[];
 const receiver=new BinaryTransfer(data=>controls.push(JSON.parse(data as string)),value=>delivered.push(value),async()=>{
  const sink=await memorySink(),tracked={...sink,async write(bytes:Uint8Array){if(phase==='write'){entered();await paused;}await sink.write(bytes);},async dispose(){disposed++;await sink.dispose();}};
  if(phase==='setup'){entered();await paused;}return tracked;
 },()=>{},30,200);
 try{
  const begin=receiver.receive(JSON.stringify({type:'binary_begin',id,size:payload.length,hash:sha256Hex(payload)}));
  let completion=begin;
  if(phase==='write'){await begin;const frame=new Uint8Array(40+payload.length);frame.set(new TextEncoder().encode(id));frame.set(payload,40);completion=receiver.receive(frame);}
  await blocked;if(ending==='close')receiver.close();
  assert.equal(await Promise.race([completion.then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),150))]),true);
  if(ending==='timeout'){await receiver.receive(JSON.stringify({id:'next'}));assert.deepEqual(delivered,[{id:'next'}]);}
  const count=controls.length;resume();await new Promise(resolve=>setImmediate(resolve));assert.equal(disposed,1);assert.equal(controls.length,count);
 }finally{resume();receiver.close();}
});

test('duplex transfer acknowledgements bypass a slow opposite-direction finalization',async()=>{
 let a!:BinaryTransfer,b!:BinaryTransfer,chainA=Promise.resolve(),chainB=Promise.resolve(),entered!:()=>void;
 const verifying=new Promise<void>(resolve=>entered=resolve),receivedA:any[]=[],receivedB:any[]=[];
 const route=(target:BinaryTransfer,data:string|Uint8Array,side:'a'|'b')=>{queueMicrotask(()=>{
  const receive=target.prepareReceive(data);if(!receive)return;
  if(side==='a')chainA=chainA.then(receive);else chainB=chainB.then(receive);
 });};
 a=new BinaryTransfer(data=>route(b,data,'b'),value=>receivedA.push(value),memorySink,()=>{},50,500);
 b=new BinaryTransfer(data=>route(a,data,'a'),value=>receivedB.push(value),async()=>{const sink=await memorySink();return{...sink,async finish(){entered();await new Promise(resolve=>setTimeout(resolve,120));return sink.finish();}};},()=>{},50,500);
 try{
  const first=a.send({id:'a-to-b',base64:'AQID'});await verifying;
  const outcomes=await Promise.allSettled([first,b.send({id:'b-to-a',base64:'BAUG'})]);
  assert.ok(outcomes.every(r=>r.status==='fulfilled'),JSON.stringify(outcomes));assert.equal(receivedA.length,1);assert.equal(receivedB.length,1);
 }finally{a.close();b.close();await Promise.allSettled([chainA,chainB]);}
});

test('binary receive progress is correlated with its envelope request and mismatches reject',async()=>{
 let a!:BinaryTransfer,b!:BinaryTransfer;const ids:(string|undefined)[]=[],delivered:any[]=[];
 a=new BinaryTransfer(data=>queueMicrotask(()=>void b.receive(data)),()=>{});
 b=new BinaryTransfer(data=>queueMicrotask(()=>void a.receive(data)),value=>delivered.push(value),memorySink,()=>{},30_000,120_000,(_done,_total,id)=>ids.push(id));
 try{await a.send({id:'reply-id',base64:'AQID'});assert.equal(delivered.length,1);assert.ok(ids.length>=3&&ids.every(id=>id==='reply-id'));}finally{a.close();b.close();}
 const controls:any[]=[],receiver=new BinaryTransfer(data=>controls.push(JSON.parse(data as string)),()=>assert.fail('mismatched reply must not deliver'));
 try{
  const payload=packEnvelope({id:'actual'}),id=crypto.randomUUID();await receiver.receive(JSON.stringify({type:'binary_begin',id,requestId:'different',size:payload.length,hash:sha256Hex(payload)}));
  const frame=new Uint8Array(40+payload.length);frame.set(new TextEncoder().encode(id));frame.set(payload,40);await receiver.receive(frame);await receiver.receive(JSON.stringify({type:'binary_end',id}));
  assert.ok(controls.some(c=>c.type==='binary_cancel'&&/request ID/.test(c.error)));
 }finally{receiver.close();}
});

test('untrusted cancellation reasons never throw out of synchronous control processing',async()=>{
 const frames:any[]=[],transfer=new BinaryTransfer(data=>frames.push(JSON.parse(data as string)),()=>{});
 try{
  const sent=transfer.send({base64:'AQID'}),rejected=assert.rejects(sent,/Transfer cancelled/),id=frames[0].id;
  assert.doesNotThrow(()=>assert.equal(transfer.receiveControl(JSON.stringify({type:'binary_cancel',id,error:{toString:0,valueOf:0}})),true));
  await rejected;
 }finally{transfer.close();}
});

test('cancellation of a queued begin retains order and does not block the next transfer',async()=>{
 const frames:any[]=[],transfer=new BinaryTransfer(data=>frames.push(JSON.parse(data as string)),()=>{});
 let queue=Promise.resolve();const enqueue=(value:unknown)=>{const receive=transfer.prepareReceive(JSON.stringify(value));if(receive)queue=queue.then(receive);};
 const bytes=packEnvelope({ok:true}),first=crypto.randomUUID(),second=crypto.randomUUID(),begin=(id:string)=>({type:'binary_begin',id,size:bytes.length,hash:sha256Hex(bytes)});
 try{
  enqueue(begin(first));enqueue({type:'binary_cancel',id:first});enqueue(begin(second));await queue;
  assert.ok(frames.some(f=>f.type==='binary_ack'&&f.id===second&&f.sequence===-1));
  assert.ok(!frames.some(f=>f.type==='binary_cancel'&&f.id===second));
 }finally{transfer.close();}
});


test('cancel before a queued begin skips its slow setup and preserves a later normal transfer',async()=>{
 let calls=0,slow=true,reply=(data:string|Uint8Array)=>{};const values:unknown[]=[];
 const transfer=new BinaryTransfer(data=>reply(data),value=>values.push(value),async()=>{calls++;return slow?new Promise(()=>{}):memorySink();},()=>{},80);
 let queue=Promise.resolve();const enqueue=(data:string|Uint8Array)=>{const receive=transfer.prepareReceive(data);if(receive)queue=queue.then(receive);};
 const bytes=packEnvelope({ok:true}),id=crypto.randomUUID();let source:BinaryTransfer|undefined;
 try{
  enqueue(JSON.stringify({type:'binary_begin',id,size:bytes.length,hash:sha256Hex(bytes)}));assert.equal(transfer.busy,true);
  enqueue(JSON.stringify({type:'binary_cancel',id}));await queue;assert.equal(calls,0);assert.equal(transfer.busy,false);
  slow=false;source=new BinaryTransfer(enqueue,()=>{},memorySink,()=>{},80);reply=data=>{void source!.receive(data);};
  await source.send({base64:'AQID'});assert.equal(values.length,1);assert.equal(calls,1);
 }finally{source?.close();transfer.close();}
});
