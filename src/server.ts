import {registerCommonDeskTools,compatibleRequest} from './common-desk-tools';
import { nextAutomaticDeskName } from './desk-launch-name';
import {MAX_WS_BYTES} from './data-limits';
import {registerPdfTools} from './pdf-tools.js';
import {pinFitFields} from './pin-fit';
import {wayfinderStartFields,wayfinderStartSchema} from './wayfinder-input';
import {DeskConnections,type DeskConnection} from './desk-connections';
import {deskTargetFields,deskTargetDescription,type DeskRequest} from './desk-target';
import { bellWaitFields } from './bell-wait.js';
import { registerPropTools } from './prop-tools.js';
import { registerStampTools } from './stamp-tools.js';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { mcpBatchSchema as batchSchema, type Request } from './model.js';
import { gridSettingsSchema } from './grid-settings.js';
import { textMeasureFields } from './text-measure.js';
import { textSelectionReadFields, textSelectionFields, textSelectionSchema } from './text-selection-input.js';
import { registerBrowserTools } from './browser-tools.js';
import { registerHelpTools } from './help-tools.js';
import { registerAssetTools } from './asset-tools.js';
import { registerDeskFileTools } from './desk-file-tools.js';
import { isStaticPathInside } from './static-path.js';
import { connectionGuidance } from './connection-guidance.js';
import { registerPairingTools } from './pairing-tools.js';
import { acknowledgeRelease } from './desk-release.js';
import { NetworkAccess } from './network-access.js';
import { registerPortTools } from './port-tools.js';
import { registerNetworkTools } from './network-tools.js';
import { HandoffTicket } from './handoff-ticket.js';
import { cameraAnimationFields, cameraMoveFields, cameraMoveSchema } from './camera-control.js';
import { lockFields } from './object-lock.js';
import { sharedReadDescriptions } from './read-tool-descriptions.js';
import { registerShareTools } from './share-tools.js';

if(process.argv.includes('--desktop')||process.env.TABLETOP_MODE==='desktop'){
  await import('./desktop-server');
}else{
const handoffTicket = new HandoffTicket();

let port = Number(process.env.TABLETOP_PORT ?? 4317);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid TABLETOP_PORT');
const tokenFromEnv = process.env.TABLETOP_TOKEN !== undefined;
const token = process.env.TABLETOP_TOKEN ?? randomBytes(16).toString('base64url');
let baseUrl = `http://127.0.0.1:${port}/`;
let connectionUrl = tokenFromEnv ? baseUrl : `${baseUrl}#token=${encodeURIComponent(token)}&port=${port}`;
if (token.length < 22) throw new Error('TABLETOP_TOKEN must be at least 22 characters');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const http = createServer(async (req, res) => {
  const host = req.headers.host;
  if (!network.allowsHost(host) || !network.allowsPeer(req.socket.remoteAddress)) { res.writeHead(403).end(); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  try {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', `http://${host}`).pathname);
    if (pathname === '/connection-policy') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ allowedHosts: network.hosts() })); return;
    }
    const path = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!isStaticPathInside(root, path)) { res.writeHead(403).end(); return; }
    const body = await readFile(path);
    res.writeHead(200, {
      'Content-Type': mime[extname(path)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: http:; frame-src https: http:; connect-src 'self' ws://127.0.0.1:* ws://localhost:* ${network.hosts(true).slice(2).map(host => `ws://${network.authority(host)}`).join(' ')}; object-src 'none'; base-uri 'none'`,
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Run npm run build first.'); }
});
const network = new NetworkAccess(http, port);
const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_BYTES });
const remotePeers = new WeakSet<WebSocket>();
const desks:DeskConnections=new DeskConnections(()=>network.isChanging,desk=>releaseDesk(desk,true),()=>handoffTicket.clear());
http.on('upgrade',(req,socket,head)=>{
 const url=new URL(req.url??'/',baseUrl),resume=url.searchParams.get('resume')==='1';
 if(url.pathname!=='/bridge'||(!resume&&url.searchParams.get('token')!==token&&!handoffTicket.allows(url.searchParams.get('token'),desks.acceptanceEpoch))||!network.allowsOrigin(req.headers.origin)||!network.allowsHost(req.headers.host)||!network.allowsPeer(req.socket.remoteAddress)){
  socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');socket.destroy();return;
 }
 if(!resume&&!desks.canBootstrap&&desks.connectedCount){socket.write('HTTP/1.1 409 Conflict\r\nConnection: close\r\n\r\n');socket.destroy();return;}
 if(network.isChanging||(!resume&&!desks.canBootstrap)||desks.pendingCount>=8){socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');socket.destroy();return;}
 wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
});
wss.on('connection',(ws:WebSocket,req:import('node:http').IncomingMessage)=>{
 if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??''))remotePeers.add(ws);
 desks.accept(ws,new URL(req.url!,baseUrl).searchParams.get('resume')!=='1');
});
async function releaseDesk(desk:DeskConnection,handoff=false):Promise<Record<string,unknown>>{
 const lanHost=network.info().lanAddresses[0];
 if(handoff&&(!network.info().lanEnabled||!lanHost))throw Error('LAN authorization required');
 if(desk.releasing||network.isChanging)throw Error('Desk release or network change in progress');
 const peer=desk.peer;
 if(!peer||!desk.connected)throw Error('Desk is disconnected');
 if(!desk.releaseCapable)throw Error('Browser does not support intentional release. Save the desk before upgrading.');
 if(desk.fileBusy||desk.pending.size)throw Error('Desk requests are pending; inspect outcomes before releasing.');
 const ticketEpoch=handoff?desks.reserveAdmission():undefined;
 desk.releasing=true;desk.gate.suspend();
 try{
  const handoffUrl=handoff?`http://${network.authority(lanHost!)}/#token=${handoffTicket.issue(ticketEpoch!)}`:undefined;
  await acknowledgeRelease(peer,3000,handoffUrl);
  desk.sharing.revoke();desk.bell.disconnect();desk.peer=null;desks.remove(desk);peer.close(4003,'Desk released');
  const opened=handoff?desks.finishAdmission(true):desks.admissionReserved?{bootstrapReady:false,waitingFor:'pending-handoff'}:desks.open();
  return {...opened,deskId:desk.deskId,released:true};
 }catch(error){if(handoff){handoffTicket.clear();desks.finishAdmission(false);}throw error;}
 finally{desk.releasing=false;}
}
const packageInfo = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
const mcp = new McpServer({ name: 'tabletop', version: packageInfo.version });
mcp.registerTool('desk_connections',{
 description:'List paired endpoints (no current desk), with deskId, connection state, name and background/title colors. Use names/colors/conversation to identify an endpoint, then supply its exact deskId on every individual tool. No model-level interpretation or backup guarantee is imposed.',inputSchema:{},annotations:{readOnlyHint:true,openWorldHint:false},
},async()=>({content:[{type:'text' as const,text:JSON.stringify({desks:await desks.list()})}]}));
mcp.registerTool('desk_message',{
 description:deskTargetDescription+'Show a temporary plain-text message above the bell on this desk. Replaces its previous message; no document edit or guaranteed receipt.',
 inputSchema:{...deskTargetFields,text:z.string().trim().min(1).max(2000),icon:z.enum(['info','success','warning','question','hint']).default('info'),durationMs:z.number().int().min(0).max(60000).default(8000)},
},async({deskId,...args})=>{try{const d=desks.get(deskId);d.bind();if(!d.toastCapable)throw Error('Browser has no message support');d.peer!.send(JSON.stringify({type:'desk_toast',...args}));return {content:[{type:'text' as const,text:JSON.stringify({deskId,status:'sent'})}]};}catch(e){return {isError:true,content:[{type:'text' as const,text:e instanceof Error?e.message:String(e)}]};}});
mcp.registerTool('desk_bell_wait',{
 description:deskTargetDescription+'Experimental bounded wait for a bell on this desk only. timeoutMs up to60000; timeout is normal. Supply epoch/afterSequence to detect changes. Waiting does not acknowledge the bell. The next targeted non-wait access acknowledges only this desk. No background wakeup, grouped wait or infinite polling. AI decides whether/how to wait on several desks. See desk_help bell-conversation.',
 inputSchema:{...deskTargetFields,...bellWaitFields},annotations:{readOnlyHint:true,openWorldHint:false},
},async({deskId,afterSequence,timeoutMs,epoch},extra)=>{try{const d=desks.get(deskId);if(!d.connected||!d.bellCapable)throw Error('No compatible desk connected');return {content:[{type:'text' as const,text:JSON.stringify({deskId,...await d.bell.wait(afterSequence,timeoutMs,epoch,extra.signal)})}]};}catch(e){return {isError:true,content:[{type:'text' as const,text:e instanceof Error?e.message:String(e)}]};}});
registerCommonDeskTools(mcp,deskId=>desks.bind(deskId));
registerBrowserTools(mcp,async()=>{
 const initialName=nextAutomaticDeskName((await desks.list()).filter(d=>d.connected).map(d=>typeof d.name==='string'?d.name:''));
 return {url:`${baseUrl}#token=${encodeURIComponent(token)}&port=${port}`,listening:network.info().listening,accepting:desks.canBootstrap&&!network.isChanging,connected:desks.connectedCount>0,initialName};
});
registerPortTools(mcp,async target=>{
 if(desks.entries.size)throw Error('Release all paired desks before changing the server port.');
 if(desks.pendingCount||network.isChanging)throw Error('Connection activity is in progress');
 const previousPort=port,changed=await network.setPort(target);port=changed.port;baseUrl=`http://127.0.0.1:${port}/`;
 connectionUrl=tokenFromEnv?baseUrl:`${baseUrl}#token=${encodeURIComponent(token)}&port=${port}`;
 if(port!==previousPort)handoffTicket.clear();return {previousPort,...changed,changed:port!==previousPort};
});
registerHelpTools(mcp);registerStampTools(mcp);registerPropTools(mcp);
registerAssetTools(mcp,deskId=>{const request=desks.bind(deskId);return payload=>compatibleRequest(request,payload);});
registerDeskFileTools(mcp,deskId=>desks.bind(deskId));
registerPdfTools(mcp,deskId=>{const request=desks.bind(deskId);return payload=>compatibleRequest(request,payload);});
registerShareTools(mcp,deskId=>{const d=desks.get(deskId);d.bind();return d.sharing;});
registerPairingTools(mcp,desks,releaseDesk);
registerNetworkTools(mcp,async enabled=>{
 if([...desks.entries].some(d=>d.releasing))throw Error('Desk release in progress');
 if(!enabled&&[...desks.entries].some(d=>d.peer&&remotePeers.has(d.peer)&&d.pending.size))throw Error('Remote browser requests pending; inspect outcomes before closing LAN.');
 const result=await network.setLan(enabled);if(!enabled){handoffTicket.clear();for(const peer of wss.clients)if(remotePeers.has(peer))peer.terminate();}return result;
});
function connectionStatus(){
 const browserConnected=desks.connectedCount>0;
 const pairingState=desks.canBootstrap?'new-pairing-open':desks.entries.size?'paired':'waiting-for-AI';
 const guidance=connectionGuidance(browserConnected,pairingState);
 return {browserConnected,pairingState,...guidance,connectionCount:desks.connectedCount,
  message:guidance.message+' '+(tokenFromEnv?'The configured TABLETOP_TOKEN is not returned; append it manually when connecting.':'The URL contains a temporary secret; do not share it publicly.')};
}
mcp.registerTool('desk_connection_info', {
  description: 'Get bootstrap URL, network status (including listening), and enabled LAN URLs without changing pairing or network access. Follow state-specific nextAction (ask-user, browser-connect, wait-for-browser, call-tool). waiting-for-AI requires choosing new/manual pairing versus recovery before using desk_browser_open (OS default browser) or presenting a URL; a URL alone cannot open acceptance. bootstrapReady means acceptance is open, not connected. paired means credentials are registered, not necessarily connected; only browserConnected:true confirms a connected browser. Only explicit human authorization allows desk_network_set to open LAN. For a device handoff explicitly desk_release the old desk first; content is never automatically saved, copied or loaded. If a nonempty original desk has unspecified content disposition, consider asking once whether to transfer it; this is advisory, not mandatory. For NEW/manual pairing first call desk_pairing_open with user approval unless release already opened acceptance. After pairing call desk_connections, then retain desk_pairing_info({deskId}) privately for each endpoint. All individual tools require deskId even with one desk; there is no current desk. Additional pairing leaves existing desks connected. After process restart restore authorized LAN intent if needed, then desk_pairing_restore with the exact record, never a new URL or browser automation. If credentials are lost, ask the human to save or manually reconnect without reload. Only generated tokens are included; configured TABLETOP_TOKEN is never disclosed and must be manually URL-encoded in #token= by the user. No HTTP token endpoint.',
  inputSchema: {}, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, async () => ({ content: [{ type: 'text', text: JSON.stringify({
  url: connectionUrl, port, tokenSource: tokenFromEnv ? 'environment' : 'generated', tokenIncluded: !tokenFromEnv,
  network: network.info(),
  connections:[...desks.entries].map(d=>({...d.metadata,deskId:d.deskId,connected:d.connected})),
  lanUrls: network.info().lanAddresses.map(host => {
    const url = `http://${network.authority(host)}/`;
    return tokenFromEnv ? url : `${url}#token=${encodeURIComponent(token)}&port=${port}`;
  }),
  ...connectionStatus(),
}) }] }));
http.on('error', error => {
  console.error('[Tabletop] Cannot listen:', error.message);
  if (!network.isChanging && (error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
    console.error(`[Tabletop] ポート${network.port}は使用中です。別のCodex・CopilotなどでTabletopが起動している可能性があります（他のアプリの場合もあります）。`);
    console.error('[Tabletop] 既存のサーバーや机を勝手に終了しないでください。既存の机を継続する場合は、起動元のエージェントから操作してください。');
    console.error('[Tabletop] 独立した机サーバーを起動する場合は、MCP起動設定の環境変数TABLETOP_PORTに別の空きポート（例: 4318）を指定し、このMCP接続だけを再起動してください。');
    console.error('[Tabletop] このサーバーはMCPツールを公開する前に起動失敗しています。「ツールがない」ときもMCP起動ログを確認してください。詳細: README.md「MCPツールが見つからない・ポート使用中」');
  }
  if (!network.isChanging) { process.exitCode = 1; void mcp.close(); }
});
await network.listen();
console.error(`[Tabletop] Open ${connectionUrl}${tokenFromEnv ? ' (manually append #token=<URL-encoded configured TABLETOP_TOKEN> in the Connection tab)' : ''}`);
const stdio=new StdioServerTransport();
await mcp.connect(stdio);
let closing = false;
async function shutdown(reason: string) {
  if (closing) return;
  closing = true;
  desks.close();
  console.error(`[Tabletop] ${new Date().toISOString()} Server stopping: ${reason}`);
  for (const ws of wss.clients) ws.close(1001, 'Server stopping');
  wss.close(); http.close();
  await Promise.allSettled([...desks.entries].map(d=>d.sharing.close())); // An opening share also aborts when its browser closes.
  await mcp.close();
}
process.stdin.on('end', () => void shutdown('stdin ended'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

}
