import {randomUuid} from './portable-crypto';
import { t, getUiLanguage } from './i18n';
import type { UiKey } from './i18n/dom';
import {BinaryTransfer} from './binary-transfer';
import {TRANSFER_IDLE_MS,TRANSFER_VERIFY_MS,TRANSFER_LEGACY_MAX_MS} from './data-limits';
import { challengeSchema, readySchema, randomHex, signPair, verifyPair, type Pairing, connectionDeskId } from './pairing-protocol';

type Callbacks = {
  identity?: (deskId:string)=>void;
  status: (state: 'waiting' | 'connected' | 'blocked' | 'released', detail: string, detailKey?: UiKey) => void;
  disconnected: () => void;
  beforeRelease?: () => void;
  fileBusy?: () => boolean;
  handoff?: (url: string) => void;
  handoffError?: (error: string) => void;
};
/** Per-tab memory only: neither documents nor browser storage contain credentials. */
export class BrowserConnection {
  private transport:BinaryTransfer|null=null;
  private pair: Pairing | null = null;
  private socket: WebSocket | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private generation = 0;
  private attempt = 0;
  private handoffRequested = false;
  private fileReady=false;
  private clipboardProgress=false;
  private filePending=new Map<string,{resolve:(value:any)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>|undefined;hardTimer?:ReturnType<typeof setTimeout>;renew?:(verifying:boolean)=>void;relay?:()=>void}>();
  private clearFiles(){this.transport?.close();this.transport=null;this.fileReady=false;this.clipboardProgress=false;for(const p of this.filePending.values()){clearTimeout(p.timer);clearTimeout(p.hardTimer);p.reject(new Error(t('connection:fileDisconnected')));}this.filePending.clear();}
  fileRequest(request:unknown,timeoutMs=0):Promise<any>{
    if(!this.fileReady||this.socket?.readyState!==WebSocket.OPEN)return Promise.reject(new Error(t('connection:fileUnsupported')));
    const id=randomUuid();return new Promise((resolve,reject)=>{
      const pending:{resolve:(value:any)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>|undefined;hardTimer?:ReturnType<typeof setTimeout>;renew?:(verifying:boolean)=>void;relay?:()=>void}={resolve,reject,timer:undefined};
      const expire=()=>{clearTimeout(pending.timer);clearTimeout(pending.hardTimer);this.filePending.delete(id);reject(new Error(t('connection:fileTimeout')));};
      const arm=(ms:number)=>{clearTimeout(pending.timer);pending.timer=setTimeout(expire,ms);};
      if(timeoutMs>0){arm(timeoutMs);if((request as {method?:string})?.method==='clipboard_lookup'){pending.hardTimer=setTimeout(expire,TRANSFER_LEGACY_MAX_MS);pending.renew=()=>arm(timeoutMs);pending.relay=()=>arm(timeoutMs);}}
      this.filePending.set(id,pending);
      void this.transport!.send({type:'file_request',id,request}).catch(error=>{clearTimeout(pending.timer);clearTimeout(pending.hardTimer);this.filePending.delete(id);reject(error);});
    });
  }
  clipboardRequest(token:string):Promise<unknown>{return this.fileRequest({method:'clipboard_lookup',token},this.clipboardProgress?2*TRANSFER_IDLE_MS+TRANSFER_VERIFY_MS:TRANSFER_LEGACY_MAX_MS);}
  constructor(private callbacks: Callbacks) {}
  private status(state:'waiting'|'blocked'|'released',key:UiKey){this.callbacks.status(state,t(key),key);}
  hasPairing() { return this.pair !== null; }
  ringBell(ids:string[],note:{text:string;draftVersion:number}) {
    if(!this.pair||this.socket?.readyState!==WebSocket.OPEN)throw new Error(t('connection:needConnection'));
    this.socket.send(JSON.stringify({type:'bell_press',ids:ids.slice(0,200),...note}));
  }
  requestHandoff() {
    if (this.handoffRequested) return;
    if (!this.pair || this.socket?.readyState !== WebSocket.OPEN) throw new Error(t('connection:needConnectionPeriod'));
    this.handoffRequested = true;
    this.socket.send(JSON.stringify({ type: 'handoff_request' }));
  }
  connect(token: string, port: string, request: (ws: WebSocket, event: MessageEvent) => void, replace = false, host = '127.0.0.1') {
    if (replace) this.pair = null;
    this.handoffRequested = false;
    const generation = ++this.generation;
    clearTimeout(this.timer); this.socket?.close();
    this.clearFiles();this.callbacks.disconnected();
    this.status('waiting','connection:waiting');
    const paired = this.pair;
    const clientNonce = randomHex();
    let serverNonce = '', candidate = paired, authenticated = false, blocked = false;
    const ws = new WebSocket(`ws://${host}:${port}/bridge${paired ? '?resume=1' : `?token=${encodeURIComponent(token)}`}`);
    this.socket = ws;
    const current = () => generation === this.generation;
    const block = () => {
      if (!current()) return;
      blocked = true; ws.close();
      this.status('blocked','connection:blocked');
    };
    const deadline = setTimeout(() => ws.close(), 9000);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', pairId: paired?.pairId ?? null, nonce: clientNonce }));
    const handle=(value:any)=>{
      if(!current())return;
      if(value.type==='file_ready'){this.fileReady=value.binaryTransfer===1;this.clipboardProgress=value.clipboardProgress===true;if(!this.fileReady)this.status('blocked','connection:oldTransfer');return;}
      if(value.type==='file_progress'){this.filePending.get(value.id)?.relay?.();return;}
      if(value.type==='file_result'){
        const pending=this.filePending.get(value.id);if(!pending)return;
        clearTimeout(pending.timer);clearTimeout(pending.hardTimer);this.filePending.delete(value.id);
        if(typeof value.error==='string')pending.reject(new Error(value.error));else pending.resolve(value.result);return;
      }
      // Async replies belong to this connection, even if it is replaced while awaiting.
      const transport=this.transport;if(!transport)return;
      const canReply=()=>current()&&this.transport===transport&&ws.readyState===WebSocket.OPEN;
      const proxy={send:(data:string)=>{
        if(!canReply())return;
        const value=JSON.parse(data);
        void transport.send(value).catch(error=>{
          if(canReply())void transport.send({id:value.id,error:error.message}).catch(()=>{});
        });
      }} as WebSocket;
      request(proxy,{data:JSON.stringify(value)} as MessageEvent);
    };
    let chain = Promise.resolve();
    ws.onmessage = event => {
      let receive:(()=>Promise<void>)|undefined;
      try{if(authenticated&&current()&&ws.readyState===WebSocket.OPEN){receive=this.transport?.prepareReceive(typeof event.data==='string'?event.data:new Uint8Array(event.data));if(!receive)return;}}catch{ws.close(1007,'Invalid transfer');return;}
      chain = chain.then(async () => {
        if (!current() || ws.readyState !== WebSocket.OPEN) return;
        if(authenticated&&(typeof event.data!=='string'||!['release','handoff_error'].includes(JSON.parse(event.data).type))){await (receive??(()=>this.transport!.receive(typeof event.data==='string'?event.data:new Uint8Array(event.data))))();return;}
        const value = JSON.parse(String(event.data));
        if (authenticated) {
          if(value.type==='file_ready'){this.fileReady=true;return;}
          if(value.type==='file_progress'){this.filePending.get(value.id)?.relay?.();return;}
      if(value.type==='file_result'){
            const pending=this.filePending.get(value.id);if(!pending)return;
            clearTimeout(pending.timer);clearTimeout(pending.hardTimer);this.filePending.delete(value.id);
            if(typeof value.error==='string')pending.reject(new Error(value.error));else pending.resolve(value.result);return;
          }
          if (value.type === 'handoff_error') {
            this.handoffRequested = false;
            this.callbacks.handoffError?.(String(value.error)); return;
          }
          if (value.type === 'release' && typeof value.id === 'string') {
            const humanHandoff = this.handoffRequested && typeof value.handoffUrl === 'string';
            try {
              if(this.transport?.busy||this.filePending.size||this.callbacks.fileBusy?.())throw Error(t('files:fileBusy'));
              if (!humanHandoff) this.callbacks.beforeRelease?.();
            }
            catch (error) {
              ws.send(JSON.stringify({ type: 'release_rejected', id: value.id, error: error instanceof Error ? error.message : String(error) }));
              return;
            }
            // Stop retries before acknowledging; the server opens acceptance only after this ACK.
            ++this.generation; clearTimeout(this.timer); clearTimeout(deadline);
            this.pair = null; this.socket = null;
            this.clearFiles();this.callbacks.disconnected();
            this.status('released','connection:released');
            ws.send(JSON.stringify({ type: 'release_ack', id: value.id }));
            ws.close(4003, 'Desk released');
            this.handoffRequested = false;
            if (humanHandoff) this.callbacks.handoff?.(value.handoffUrl);
          } else handle(value);
          return;
        }
        if (value.type === 'challenge') {
          const challenge = challengeSchema.parse(value);
          if (serverNonce || (paired && challenge.pairing)) { block(); return; }
          candidate = paired ?? challenge.pairing ?? null; serverNonce = challenge.nonce;
          if (!candidate || !await verifyPair(candidate, 'server', clientNonce, serverNonce, challenge.proof)) { block(); return; }
          const proof = await signPair(candidate, 'client', clientNonce, serverNonce);
          if (!current() || ws.readyState !== WebSocket.OPEN) return;
          ws.send(JSON.stringify({ type: 'proof', proof }));
        } else {
          const ready = readySchema.parse(value);
          if (!candidate || !serverNonce || !await verifyPair(candidate, 'ready', clientNonce, serverNonce, ready.proof)) { block(); return; }
          if (!current() || ws.readyState !== WebSocket.OPEN) return;
          this.pair = candidate; authenticated = true; this.attempt = 0;
          ws.binaryType='arraybuffer';
          this.transport=new BinaryTransfer(data=>ws.send(data as any),handle,undefined,(done,total)=>{const message=document.querySelector('#message');if(message){message.removeAttribute('data-i18n');message.textContent=t('connection:progress',{percent:Math.round(done/total*100),done:done.toLocaleString(getUiLanguage()),total:total.toLocaleString(getUiLanguage())});}},TRANSFER_IDLE_MS,TRANSFER_VERIFY_MS,(done,total,requestId)=>{for(const [id,pending] of this.filePending)if(requestId===undefined||id===requestId)pending.renew?.(done===total);});
          this.callbacks.identity?.(connectionDeskId(candidate.pairId));
          ws.send(JSON.stringify({ type: 'capabilities', release: true, bell:true, toast:true, fileOperations:true, binaryTransfer:1,clipboardProgress:true }));
          clearTimeout(deadline); this.callbacks.status('connected', '');
        }
      }).catch(block);
    };
    ws.onerror = () => {}; // Ordinary downtime is quiet; close schedules the retry.
    ws.onclose = event => {
      clearTimeout(deadline);
      if (!current() || blocked) return;
      this.clearFiles();this.callbacks.disconnected();
      if (event.code === 4003) { block(); return; }
      this.status('waiting','connection:waiting');
      const delay = [250, 1000, 2000, 5000][Math.min(this.attempt++, 3)];
      this.timer = setTimeout(() => this.connect(token, port, request, false, host), delay);
    };
  }
}
