import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer} from 'node:http';
import {WebSocket} from 'ws';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {BinaryTransfer} from '../src/binary-transfer';
import {Desk,dispatch} from '../src/model';
import {pairPeer} from './pairing-peer';
import {randomHex} from '../src/pairing-protocol';

async function freePort(){
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
 const port=(server.address() as {port:number}).port;await new Promise<void>(r=>server.close(()=>r()));return port;
}
async function start(port:number,prelude?:string){
 const env:Record<string,string>={...Object.fromEntries(Object.entries(process.env).filter((pair):pair is [string,string]=>pair[1]!==undefined)),TABLETOP_PORT:String(port),BROWSER:'/bin/false',DISPLAY:'',WAYLAND_DISPLAY:'',DBUS_SESSION_BUS_ADDRESS:''};
 delete env.TABLETOP_TOKEN;
 const transport=new StdioClientTransport({command:process.execPath,cwd:process.cwd(),
  args:prelude?['--import','tsx','--input-type=module','--eval',`${prelude}; await import('./src/server.ts');`]:['--import','tsx','src/server.ts'],env:env as Record<string,string>,stderr:'pipe'});
 let log='';transport.stderr?.on('data',chunk=>{log+=chunk.toString();});
 const client=new Client({name:'startup-conflict',version:'1'});
 const raw=(name:string,args:Record<string,unknown>={})=>client.callTool({name,arguments:args});
 const call=async(name:string,args:Record<string,unknown>={})=>{
  const r=await raw(name,args);assert.notEqual(r.isError,true,JSON.stringify(r));return JSON.parse((r.content as {text:string}[])[0].text);
 };
 const close=async()=>{await client.close();await transport.close();};
 try{await client.connect(transport);}catch(error){await close();throw error;}
 return{client,raw,call,close,log:()=>log};
}
async function peer(server:Awaited<ReturnType<typeof start>>,name:string,localAddress?:string){
 await server.call('desk_pairing_open',{confirm:true});
 const info=await server.call('desk_connection_info'),url=new URL(info.url),token=new URLSearchParams(url.hash.slice(1)).get('token')!;
 const paired=await pairPeer(`${url.origin.replace('http:','ws:')}/bridge?token=${encodeURIComponent(token)}`,url.origin,undefined,localAddress?{localAddress}:undefined);
 const desk=new Desk();dispatch(desk,{method:'execute',operations:[{kind:'desk_rename',name},{kind:'add',object:{id:'same',type:'text',text:name}}]});
 let hold=false,held:(()=>void)|undefined,notify:(()=>void)|undefined;
 const binary=new BinaryTransfer(data=>paired.ws.send(data),message=>{
  if(!message.request)return;
  const respond=()=>void binary.send({id:message.id,result:dispatch(desk,message.request)});
  if(hold&&message.request.method==='summary'){hold=false;held=respond;notify?.();return;}
  respond();
 });
 paired.ws.on('message',(data,isBinary)=>void binary.receive(isBinary?new Uint8Array(data as Buffer):data.toString()));
 paired.ws.once('close',()=>binary.close());
 return{...paired,desk,holdSummary:()=>{hold=true;return new Promise<void>(r=>{notify=r;});},release:()=>held?.()};
}

// Exercise LAN policy on loopback only: never expose the test to a real network.
const loopbackNetwork=`import {NetworkAccess} from './src/network-access.ts';
const listen=NetworkAccess.prototype.listen;
NetworkAccess.prototype.listen=function(){this.addresses=()=>['192.168.1.2'];this.bindHost=()=> '127.0.0.1';return listen.call(this);}`;

for(const failedBinds of [1,2]){
 test(`failed LAN shutdown enforces the resulting policy on authenticated remote sockets (${failedBinds} failed binds)`,{timeout:20_000},async()=>{
  const faults=`${loopbackNetwork};
const setLan=NetworkAccess.prototype.setLan;
NetworkAccess.prototype.setLan=function(enabled){
 if(!enabled){let attempts=0;this.bindHost=()=>{if(attempts++<${failedBinds})throw Error('isolated LAN bind failure');return '127.0.0.1';};}
 return setLan.call(this,enabled);
}`;
  const server=await start(await freePort(),faults);let remote:Awaited<ReturnType<typeof peer>>|undefined;
  try{
   await server.call('desk_network_set',{enabled:true,confirm:true});
   remote=await peer(server,'remote desk','127.0.0.2');
   assert.equal((await server.call('desk_summary',{deskId:remote.deskId})).name,'remote desk');
   const closed=failedBinds===2?once(remote.ws,'close'):undefined;
   assert.equal((await server.raw('desk_network_set',{enabled:false,confirm:true})).isError,true);
   if(closed)await closed;
   const info=await server.call('desk_connection_info');
   assert.equal(info.network.lanEnabled,failedBinds===1);assert.equal(info.network.listening,failedBinds===1);
   assert.equal(info.browserConnected,failedBinds===1);
   if(failedBinds===1){
    assert.equal(remote.ws.readyState,WebSocket.OPEN);
    assert.equal((await server.call('desk_summary',{deskId:remote.deskId})).name,'remote desk');
   }else assert.equal(remote.ws.readyState,WebSocket.CLOSED);
  }finally{remote?.ws.terminate();await server.close();}
 });
}

for(const connectedDesk of [false,true]){
 test(`LAN shutdown closes unauthenticated remote sockets without stopping local connections (paired desk: ${connectedDesk})`,{timeout:20_000},async()=>{
  const server=await start(await freePort(),loopbackNetwork),sockets:WebSocket[]=[];
  let local:Awaited<ReturnType<typeof peer>>|undefined;
  try{
   if(connectedDesk)local=await peer(server,'local stays');
   await server.call('desk_network_set',{enabled:true,confirm:true});
   await server.call('desk_pairing_open',{confirm:true});
   const info=await server.call('desk_connection_info'),url=new URL(info.url),token=new URLSearchParams(url.hash.slice(1)).get('token')!;
   const bridge=url.origin.replace('http:','ws:')+'/bridge';
   const initial=new WebSocket(`${bridge}?token=${encodeURIComponent(token)}`,{origin:url.origin,localAddress:'127.0.0.2'});
   sockets.push(initial);await once(initial,'open');
   const challenge=once(initial,'message');initial.send(JSON.stringify({type:'hello',pairId:null,nonce:randomHex()}));
   assert.equal(JSON.parse(String((await challenge)[0])).type,'challenge');
   // Leave one socket waiting for proof and another waiting for routing hello.
   const routing=new WebSocket(`${bridge}?resume=1`,{origin:url.origin,localAddress:'127.0.0.2'});
   sockets.push(routing);await once(routing,'open');
   const localWaiting=new WebSocket(`${bridge}?token=${encodeURIComponent(token)}`,{origin:url.origin});
   sockets.push(localWaiting);await once(localWaiting,'open');
   const closed=sockets.slice(0,2).map(ws=>once(ws,'close'));
   const stopped=await server.call('desk_network_set',{enabled:false,confirm:true});
   assert.equal(stopped.lanEnabled,false);assert.equal(stopped.listening,true);await Promise.all(closed);
   assert.equal(localWaiting.readyState,WebSocket.OPEN);
   assert.equal((await server.call('desk_connection_info')).connectionCount,connectedDesk?1:0);
   if(local)assert.equal((await server.call('desk_summary',{deskId:local.deskId})).name,'local stays');
  }finally{for(const ws of sockets)ws.terminate();local?.ws.terminate();await server.close();}
 });
}

test('offline recovery clears an old handoff ticket after a failed attempt on the same target port',{timeout:20_000},async()=>{
 const ticket='isolated-handoff-ticket-0123456789',target=await freePort();
 const faults=`import {HandoffTicket} from './src/handoff-ticket.ts';
const allows=HandoffTicket.prototype.allows;let seeded=false;
HandoffTicket.prototype.allows=function(value,epoch){
 if(!seeded){seeded=true;this.ticket={token:${JSON.stringify(ticket)},expires:Date.now()+300000,epoch};}
 return allows.call(this,value,epoch);
};
import {NetworkAccess} from './src/network-access.ts';
const setPort=NetworkAccess.prototype.setPort;let first=true;
NetworkAccess.prototype.setPort=function(port){
 if(first){first=false;let attempts=0;this.bindHost=host=>{if(attempts++<3)throw Error('isolated bind failure');return host;};}
 return setPort.call(this,port);
}`;
 const server=await start(await freePort(),faults);let probe:WebSocket|undefined;
 try{
  await server.call('desk_pairing_open',{confirm:true});
  const initial=await server.call('desk_connection_info'),origin=new URL(initial.url).origin;
  // Seed a valid, unused ticket at the real gate without completing a pairing.
  probe=new WebSocket(`${origin.replace('http:','ws:')}/bridge?token=${ticket}`,{origin});
  await once(probe,'open');const closed=once(probe,'close');probe.close();await closed;
  // The client's close event can precede server-side admission cleanup.
  // Retry only the pre-mutation activity guard, never a bind/recovery result.
  const deadline=Date.now()+3_000;
  let first=await server.raw('desk_port_set',{port:target,confirm:true});
  const admissionPending=()=>first.isError===true&&(first.content as {text?:string}[]).some(item=>item.text==='Connection activity is in progress');
  while(admissionPending()&&Date.now()<deadline){
   await delay(10);first=await server.raw('desk_port_set',{port:target,confirm:true});
  }
  assert.equal(first.isError,true);
  assert.match(JSON.stringify(first.content),/Port change and rollback failed/);
  assert.equal((await server.call('desk_connection_info')).network.listening,false);
  const second=await server.raw('desk_port_set',{port:target,confirm:true});assert.equal(second.isError,true);
  assert.equal((await server.call('desk_connection_info')).port,target);
  assert.equal((await server.call('desk_port_set',{port:target,confirm:true})).listening,true);
  const status=await new Promise<number|undefined>((resolve,reject)=>{
   const ws=probe=new WebSocket(`ws://127.0.0.1:${target}/bridge?token=${ticket}`,{origin:`http://127.0.0.1:${target}`});
   ws.on('error',()=>{});ws.once('open',()=>{ws.terminate();resolve(101);});
   ws.once('unexpected-response',(_req,res)=>{res.resume();ws.terminate();resolve(res.statusCode);});
   ws.once('close',()=>reject(Error('Ticket probe closed before a response')));
  });
  assert.equal(status,403);
  const current=await peer(server,'recovered');current.ws.terminate();
 }finally{probe?.terminate();await server.close();}
});

test('occupied startup keeps MCP tools available and recovers only the later server on another port',{timeout:30_000},async()=>{
 const initial=await freePort(),first=await start(initial),second=await start(initial);
 const occupied=createServer((_req,res)=>res.end('occupied retry'));occupied.listen(0,'127.0.0.1');await once(occupied,'listening');
 const busy=(occupied.address() as {port:number}).port,peers:Awaited<ReturnType<typeof peer>>[]=[];
 try{
  assert.ok((await second.client.listTools()).tools.some(t=>t.name==='desk_port_set'));
  const a=await peer(first,'A1'),a2=await peer(first,'A2');peers.push(a,a2);
  const offline=await second.call('desk_connection_info');
  assert.equal(offline.port,initial);assert.equal(offline.network.listening,false);assert.equal(offline.network.lastError.code,'EADDRINUSE');
  assert.equal(offline.url,null);assert.deepEqual(offline.lanUrls,[]);assert.equal(offline.tokenIncluded,false);assert.equal(offline.bootstrapReady,false);
  assert.equal(offline.nextAction.topic,'listener-recovery');assert.deepEqual(await second.call('desk_connection_info'),offline);
  assert.deepEqual((await second.call('desk_connections')).desks,[]);
  for(const [name,args] of [
   ['desk_pairing_open',{confirm:true}],['desk_pairing_restore',{pairing:a.pairing}],
   ['desk_browser_open',{mode:'connected'}],['desk_browser_open',{mode:'standalone'}],
  ] as [string,Record<string,unknown>][]){assert.equal((await second.raw(name,args)).isError,true);assert.deepEqual(await second.call('desk_connection_info'),offline);}
  assert.equal((await second.raw('desk_port_set',{port:busy})).isError,true);
  assert.equal((await second.raw('desk_port_set',{port:busy,confirm:true})).isError,true);
  const failed=await second.call('desk_connection_info');assert.equal(failed.port,busy);assert.equal(failed.network.lastError.port,busy);assert.equal(failed.network.listening,false);assert.equal(failed.url,null);
  assert.equal(await (await fetch(`http://127.0.0.1:${busy}`,{headers:{Connection:'close'}})).text(),'occupied retry');
  assert.equal((await first.call('desk_summary',{deskId:a.deskId})).name,'A1');
  const target=await freePort(),changed=await second.call('desk_port_set',{port:target,confirm:true});
  assert.equal(changed.port,target);assert.equal(changed.listening,true);assert.equal(changed.lastError,null);
  const recovered=await second.call('desk_connection_info');assert.equal(new URL(recovered.url).port,String(target));assert.equal(recovered.network.listening,true);assert.equal(recovered.network.lastError,null);
  const b=await peer(second,'B1'),b2=await peer(second,'B2');peers.push(b,b2);
  assert.equal((await first.call('desk_connections')).desks.length,2);assert.equal((await second.call('desk_connections')).desks.length,2);
  assert.equal((await second.raw('desk_port_set',{port:await freePort(),confirm:true})).isError,true);
  const bClosed=once(b.ws,'close');b.ws.close();await bClosed;
  // Even disconnected registered desks continue to guard their port.
  assert.equal((await second.raw('desk_port_set',{port:target,confirm:true})).isError,true);
  assert.equal((await second.call('desk_get',{deskId:b2.deskId,id:'same'})).text,'B2');
  const received=a.holdSummary(),pending=first.call('desk_summary',{deskId:a.deskId});await received;
  await second.close();a.release();assert.equal((await pending).name,'A1');
  assert.equal((await first.call('desk_get',{deskId:a2.deskId,id:'same'})).text,'A2');
  assert.match(second.log(),/EADDRINUSE/);assert.match(second.log(),/MCPは稼働を続けます/);assert.match(second.log(),/desk_port_set/);
  for(const server of [first,second]){assert.doesNotMatch(server.log(),/token=|secret=/);}
 }finally{
  for(const p of peers)p.ws.terminate();await second.close();await first.close();await new Promise<void>(r=>occupied.close(()=>r()));
 }
});

test('startup failure can retry the same port after it becomes free without restarting MCP',{timeout:15_000},async()=>{
 const existing=createServer();existing.listen(0,'127.0.0.1');await once(existing,'listening');
 const port=(existing.address() as {port:number}).port,server=await start(port);
 try{
  assert.equal((await server.call('desk_connection_info')).network.listening,false);
  await new Promise<void>(r=>existing.close(()=>r()));
  const retried=await server.call('desk_port_set',{port,confirm:true});assert.equal(retried.changed,false);assert.equal(retried.listening,true);
  assert.equal((await server.call('desk_connection_info')).network.lastError,null);
  await server.call('desk_pairing_open',{confirm:true});assert.equal((await server.call('desk_connection_info')).bootstrapReady,true);
 }finally{await server.close();if(existing.listening)await new Promise<void>(r=>existing.close(()=>r()));}
});

test('pairing and concurrent retries cannot interleave with a listener change',{timeout:15_000},async()=>{
 const initial=await freePort(),target=await freePort();
 const prelude=`import {Server} from 'node:net'; const original=Server.prototype.listen; Server.prototype.listen=function(...args){if(args[0]===${target}){setTimeout(()=>original.apply(this,args),250);return this;}return original.apply(this,args);}`;
 const server=await start(initial,prelude);
 try{
  const changing=server.call('desk_port_set',{port:target,confirm:true});
  let state;for(let i=0;i<30;i++){state=await server.call('desk_connection_info');if(state.nextAction.kind==='wait-for-server')break;await new Promise(r=>setTimeout(r,5));}
  assert.equal(state.nextAction.kind,'wait-for-server');assert.equal(state.url,null);assert.equal(state.bootstrapReady,false);
  const pairing={pairId:crypto.randomUUID(),secret:'a'.repeat(64),token:'b'.repeat(64)};
  for(const [name,args] of [
   ['desk_pairing_open',{confirm:true}],['desk_pairing_restore',{pairing}],
   ['desk_port_set',{port:initial,confirm:true}],['desk_network_set',{enabled:false,confirm:true}],
   ['desk_browser_open',{mode:'standalone'}],
  ] as [string,Record<string,unknown>][]){assert.equal((await server.raw(name,args)).isError,true);}
  assert.equal((await changing).port,target);assert.deepEqual((await server.call('desk_connections')).desks,[]);
  const ready=await server.call('desk_connection_info');assert.equal(ready.port,target);assert.equal(new URL(ready.url).port,String(target));assert.equal(ready.bootstrapReady,false);
 }finally{await server.close();}
});
