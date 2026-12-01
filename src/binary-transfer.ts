import {MAX_WS_BYTES,MAX_DESK_BYTES,MAX_MANIFEST_BYTES,TRANSFER_CHUNK_BYTES,TRANSFER_IDLE_MS,TRANSFER_VERIFY_MS} from './data-limits';
import {randomUuid,sha256Hex} from './portable-crypto';
import {packEnvelope,unpackEnvelope,binaryPrefix} from './binary-envelope';
export interface TransferSink{write(bytes:Uint8Array):Promise<void>;finish():Promise<Uint8Array>;dispose():Promise<void>}
export const memorySink=async():Promise<TransferSink>=>{const parts:Uint8Array[]=[];return{async write(b){parts.push(b.slice());},async finish(){const size=parts.reduce((n,b)=>n+b.length,0),out=new Uint8Array(size);let offset=0;for(const p of parts){out.set(p,offset);offset+=p.length;}parts.length=0;return out;},async dispose(){parts.length=0;}};};
const MAX_TRANSFER_BYTES=MAX_DESK_BYTES+MAX_MANIFEST_BYTES+4;
const uuid=/^[a-f0-9-]{36}$/;
/** Stop-and-wait, SHA-256 checked, per-connection binary transport. */
export class BinaryTransfer{
 private outgoing?:{id:string;ack?:{sequence:number;resolve:()=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>;verifying?:boolean}};
 private incoming?:{id:string;size:number;hash:string;requestId?:string;sequence:number;received:number;sink:TransferSink;disposal?:Promise<void>;cancelIO?:(message:string)=>void;cancelVerification?:(message:string)=>void;timer?:ReturnType<typeof setTimeout>};
 private opening?:{id:string;sink?:TransferSink;disposal?:Promise<void>;cancelIO?:(message:string)=>void};
 private closed=false;
 private queuedBegins=new Map<string,Set<{cancelled:boolean}>>();
 get busy(){return !!(this.outgoing||this.incoming||this.opening||this.queuedBegins.size);}
 constructor(private wire:(data:string|Uint8Array)=>void,private deliver:(value:any)=>void,private sink=memorySink,private progress:(done:number,total:number)=>void=()=>{},private idleMs=TRANSFER_IDLE_MS,private verificationMs=TRANSFER_VERIFY_MS,private receivedProgress:(done:number,total:number,requestId?:string)=>void=()=>{}){}
 async send(value:unknown){
  if(this.closed)throw Error('Connection closed');
  // Small control messages do not occupy the bulk-transfer slot.
  const binary=(v:unknown,key?:string):boolean=>binaryPrefix(v,key)!==undefined||!!v&&typeof v==='object'&&Object.entries(v).some(([name,item])=>binary(item,name));
  if(!binary(value)){const text=JSON.stringify(value);if(text.length<=TRANSFER_CHUNK_BYTES&&new TextEncoder().encode(text).length<=TRANSFER_CHUNK_BYTES){this.wire(text);return;}}
  if(this.outgoing)throw Error('Another binary transfer is in progress');
  const state={id:randomUuid()} as NonNullable<BinaryTransfer['outgoing']>;this.outgoing=state;
  try{
   const bytes=packEnvelope(value),hash=sha256Hex(bytes),id=(value as {id?:unknown})?.id;
   const requestId=typeof id==='string'&&id.length>0&&id.length<=100?id:undefined;
   await this.exchange(state,-1,JSON.stringify({type:'binary_begin',id:state.id,size:bytes.length,hash,...(requestId?{requestId}:{}),purpose:(value as any)?.request?.method??(value as any)?.request?.action??(value as any)?.type??'result'}));
   for(let offset=0,sequence=0;offset<bytes.length;offset+=TRANSFER_CHUNK_BYTES,sequence++){
    const chunk=bytes.subarray(offset,offset+TRANSFER_CHUNK_BYTES),frame=new Uint8Array(40+chunk.length);frame.set(new TextEncoder().encode(state.id));new DataView(frame.buffer).setUint32(36,sequence);frame.set(chunk,40);
    await this.exchange(state,sequence,frame);this.progress(offset+chunk.length,bytes.length);
   }
   await this.exchange(state,-2,JSON.stringify({type:'binary_end',id:state.id}));
  }catch(error){this.control({type:'binary_cancel',id:state.id,error:error instanceof Error?error.message:String(error)});throw error;}
  finally{if(state.ack){clearTimeout(state.ack.timer);state.ack=undefined;}if(this.outgoing===state)this.outgoing=undefined;}
 }
 private exchange(state:NonNullable<BinaryTransfer['outgoing']>,sequence:number,data:string|Uint8Array){if(this.closed)return Promise.reject(Error('Connection closed during transfer'));return new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>{state.ack=undefined;reject(Error('Binary transfer made no progress for 30 seconds'));},this.idleMs);state.ack={sequence,resolve,reject,timer};try{this.wire(data);}catch(e){clearTimeout(timer);state.ack=undefined;reject(e);}});}
 private control(value:unknown){if(!this.closed)try{this.wire(JSON.stringify(value));}catch{}}
 private touch(){const state=this.incoming;if(!state)return;clearTimeout(state.timer);state.timer=setTimeout(()=>{void this.abortIncoming('Binary transfer made no progress for 30 seconds');},this.idleMs);}
 private disposeIncoming(state:{sink?:TransferSink;disposal?:Promise<void>}){if(!state.sink)return Promise.resolve();return state.disposal??=Promise.resolve().then(()=>state.sink!.dispose());}
 private async waitIO<T>(state:{cancelIO?:(message:string)=>void},work:()=>Promise<T>){
  const end=performance.now()+this.idleMs;let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{state.cancelIO=message=>reject(Error(message));timer=setTimeout(()=>reject(Error('Binary transfer I/O timed out')),this.idleMs);});
  try{const result=await Promise.race([deadline,Promise.resolve().then(work)]);if(performance.now()>=end)throw Error('Binary transfer I/O timed out');return result;}
  finally{clearTimeout(timer);state.cancelIO=undefined;}
 }
 private abortOpening(message:string){const state=this.opening;if(!state)return;this.opening=undefined;state.cancelIO?.(message);this.control({type:'binary_cancel',id:state.id,error:message});void this.disposeIncoming(state).catch(()=>{});}
 private abortIncoming(message:string){
  const state=this.incoming;if(!state)return;this.incoming=undefined;clearTimeout(state.timer);state.cancelVerification?.(message);state.cancelIO?.(message);
  this.control({type:'binary_cancel',id:state.id,error:message});void this.disposeIncoming(state).catch(()=>{});
 }
 private async verifyIncoming(state:NonNullable<BinaryTransfer['incoming']>){
  const deadlineAt=performance.now()+this.verificationMs;
  const checkDeadline=()=>{if(performance.now()>=deadlineAt)throw Error('Binary transfer verification timed out');};
  let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{state.cancelVerification=message=>reject(Error(message));timer=setTimeout(()=>reject(Error('Binary transfer verification timed out')),this.verificationMs);});
  try{return await Promise.race([deadline,(async()=>{
   const bytes=await state.sink.finish();if(this.closed||this.incoming!==state)return;checkDeadline();
   if(bytes.length!==state.size||sha256Hex(bytes)!==state.hash)throw Error('Binary transfer checksum mismatch');
   const decoded=unpackEnvelope(bytes);if(state.requestId!==undefined&&decoded?.id!==state.requestId)throw Error('Binary transfer request ID mismatch');checkDeadline();await this.disposeIncoming(state);checkDeadline();return{decoded,deadlineAt};
  })()]);}finally{clearTimeout(timer);state.cancelVerification=undefined;}
 }
 /** Prepare at frame arrival, before placing the returned operation in the receive queue. */
 prepareReceive(data:string|Uint8Array):(()=>Promise<void>)|undefined{
  if(this.closed)return;
  let value:any;try{if(typeof data==='string'&&data.length<=MAX_WS_BYTES)value=JSON.parse(data);}catch{}
  let cancelledQueued=false;
  if(value?.type==='binary_cancel')for(const queued of this.queuedBegins.get(value.id)??[]){queued.cancelled=true;cancelledQueued=true;}
  if(this.receiveControl(data)||cancelledQueued)return;
  const queued={cancelled:false},id=value?.type==='binary_begin'&&typeof value.id==='string'&&uuid.test(value.id)?value.id:undefined;
  if(id){let entries=this.queuedBegins.get(id);if(!entries)this.queuedBegins.set(id,entries=new Set());entries.add(queued);}
  return async()=>{
   if(id){const entries=this.queuedBegins.get(id);entries?.delete(queued);if(!entries?.size)this.queuedBegins.delete(id);}
   if(!queued.cancelled)await this.receive(data);
  };
 }
 /** Control replies cannot wait behind filesystem work in the data queue. Authentication is the caller's responsibility. */
 receiveControl(data:string|Uint8Array):boolean{
  if(this.closed||typeof data!=='string'||data.length>MAX_WS_BYTES)return false;
  let value:any;try{value=JSON.parse(data);}catch{return false;}
  if(!value||typeof value!=='object')return false;
  if(!['binary_ack','binary_verifying','binary_cancel'].includes(value.type))return false;
  if(new TextEncoder().encode(data).length>MAX_WS_BYTES)return false;
  if(value.type==='binary_verifying'){const s=this.outgoing,a=s?.ack;if(s&&s.id===value.id&&a?.sequence===-2&&!a.verifying){clearTimeout(a.timer);a.verifying=true;a.timer=setTimeout(()=>{if(s.ack===a){s.ack=undefined;a.reject(Error('Binary transfer verification timed out; outcome may be unknown. Inspect this desk before retrying; no automatic replay.'));}},this.verificationMs);}return true;}
  if(value.type==='binary_ack'){const s=this.outgoing,a=s?.ack;if(s&&a&&s.id===value.id&&a.sequence===value.sequence){clearTimeout(a.timer);s.ack=undefined;a.resolve();}return true;}
  const s=this.outgoing;if(s?.id!==value.id&&this.opening?.id!==value.id&&this.incoming?.id!==value.id)return false;
  if(s&&s.id===value.id&&s.ack){clearTimeout(s.ack.timer);s.ack.reject(Error(typeof value.error==='string'?value.error:'Transfer cancelled'));s.ack=undefined;}
  if(this.opening?.id===value.id)this.abortOpening('Transfer cancelled');
  if(this.incoming?.id===value.id)this.abortIncoming('Transfer cancelled');return true;
 }
 async receive(data:string|Uint8Array){
  if(this.closed)return;
  if(this.receiveControl(data))return;
  try{
   if(typeof data!=='string'){
    const s=this.incoming;if(!s||data.length<41||data.length>TRANSFER_CHUNK_BYTES+40)throw Error('Unexpected binary chunk');
    const id=new TextDecoder().decode(data.subarray(0,36)),sequence=new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(36);
    if(id!==s.id||sequence!==s.sequence||s.received+data.length-40>s.size||data.length-40!==Math.min(TRANSFER_CHUNK_BYTES,s.size-s.received))throw Error('Invalid chunk order or size');
    clearTimeout(s.timer);await this.waitIO(s,()=>s.sink.write(data.subarray(40)));if(this.closed||this.incoming!==s)return;s.received+=data.length-40;s.sequence++;this.touch();this.receivedProgress(s.received,s.size,s.requestId);this.progress(s.received,s.size);this.control({type:'binary_ack',id:s.id,sequence});return;
   }
   if(new TextEncoder().encode(data).length>MAX_WS_BYTES)throw Error('Message exceeds 20MB');
   const value=JSON.parse(data);
   // An unmatched cancel stays ordered behind any queued begin, then is harmless if still unmatched.
   if(value.type==='binary_cancel')return;
   if(value.type==='binary_begin'){
    if((value.requestId!==undefined&&(typeof value.requestId!=='string'||!value.requestId.length||value.requestId.length>100))||this.incoming||this.opening||!uuid.test(value.id)||!Number.isSafeInteger(value.size)||value.size<4||value.size>MAX_TRANSFER_BYTES||!/^[a-f0-9]{64}$/.test(value.hash)){this.control({type:'binary_cancel',id:value.id,error:'Invalid or overlapping transfer'});return;}
    const state:NonNullable<BinaryTransfer['opening']>={id:value.id};this.opening=state;
    try{
     const sink=await this.waitIO(state,async()=>{const created=await this.sink();state.sink=created;if(this.closed||this.opening!==state)void this.disposeIncoming(state).catch(()=>{});return created;});
     if(this.closed||this.opening!==state)return;this.opening=undefined;
     this.incoming={id:value.id,size:value.size,hash:value.hash,requestId:value.requestId,sequence:0,received:0,sink};this.touch();this.receivedProgress(0,value.size,value.requestId);this.control({type:'binary_ack',id:value.id,sequence:-1});
    }catch(error){if(this.opening===state)this.abortOpening(error instanceof Error?error.message:String(error));}return;
   }
   if(value.type==='binary_end'){
    const s=this.incoming;if(!s||s.id!==value.id||s.received!==s.size)throw Error('Incomplete transfer');clearTimeout(s.timer);this.receivedProgress(s.received,s.size,s.requestId);this.control({type:'binary_verifying',id:s.id});
    const verified=await this.verifyIncoming(s);if(this.closed||this.incoming!==s||!verified)return;if(performance.now()>=verified.deadlineAt)throw Error('Binary transfer verification timed out');const {decoded}=verified;this.incoming=undefined;this.control({type:'binary_ack',id:s.id,sequence:-2});this.deliver(decoded);return;
   }
   this.deliver(value);
  }catch(error){await this.abortIncoming(error instanceof Error?error.message:String(error));}
 }
 close(){this.closed=true;this.queuedBegins.clear();const s=this.outgoing;if(s?.ack){clearTimeout(s.ack.timer);s.ack.reject(Error('Connection closed during transfer'));s.ack=undefined;}this.abortOpening('Connection closed');this.abortIncoming('Connection closed');}
}
