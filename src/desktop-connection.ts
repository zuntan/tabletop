import {readFile,stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {request as httpRequest} from 'node:http';
import {z} from 'zod';
import type {DeskRequestFactory,DeskRequest} from './desk-target';
import {MAX_DESK_FILE_BYTES} from './desk-file';

const descriptor=z.object({port:z.number().int().min(1).max(65535),token:z.string().regex(/^[a-f0-9]{64}$/),deskId:z.string().min(1).max(100)}).strict();
export function desktopConnectionPath(){
  if(process.env.TABLETOP_DESKTOP_CONNECTION)return process.env.TABLETOP_DESKTOP_CONNECTION;
  const base=process.platform==='win32'?process.env.LOCALAPPDATA??join(homedir(),'AppData','Local')
    :process.platform==='darwin'?join(homedir(),'Library','Application Support'):process.env.XDG_DATA_HOME??join(homedir(),'.local','share');
  return join(base,'io.github.zuntan.tabletop.desktop-prototype','connection.json');
}
/** The descriptor is private local discovery, never an AI-visible credential. */
export async function readDesktopConnection(path=desktopConnectionPath()){
  try{
    const info=await stat(path);
    if(info.size>4096||!info.isFile())throw Error('Invalid desktop connection file');
    if(process.platform!=='win32'&&(info.mode&0o077||info.uid!==process.getuid?.()))throw Error('Desktop connection file must be private to this user');
    return descriptor.parse(JSON.parse(await readFile(path,'utf8')));
  }catch(error){throw new Error('Open Tabletop Desktop first. Its private connection file must be accessible to this user.',{cause:error});}
}
async function send(info:z.infer<typeof descriptor>,payload:unknown):Promise<unknown>{
  return new Promise((resolve,reject)=>{
    const data=Buffer.from(JSON.stringify(payload));
    const request=httpRequest({hostname:'127.0.0.1',port:info.port,path:'/request',method:'POST',headers:{'Content-Type':'application/json','Content-Length':data.length,Authorization:`Bearer ${info.token}`}},response=>{
      if(response.statusCode!==200){response.resume();reject(Error(`Desktop is unavailable (${response.statusCode}); inspect before retrying edits.`));return;}
      const chunks:Buffer[]=[];let size=0;
      response.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>MAX_DESK_FILE_BYTES*1.4+1024*1024){response.destroy();reject(Error('Desktop response is too large'));}else chunks.push(chunk);});
      response.on('error',()=>reject(Error('Desktop disconnected; outcome may be unknown. Inspect before retrying.')));
      response.on('end',()=>{try{const value=JSON.parse(Buffer.concat(chunks).toString());if(typeof value.error==='string')reject(Error(value.error));else resolve(value.result);}catch(error){reject(error);}});
    });
    request.setTimeout(35_000,()=>request.destroy(Error('Desktop response timed out; inspect before retrying edits.')));
    request.on('error',()=>reject(Error('Tabletop Desktop is unavailable. Open the application; inspect before retrying edits.')));
    request.end(data);
  });
}
export function desktopRequestFactory(path=desktopConnectionPath()):DeskRequestFactory{
  return deskId=>{
    // Pin discovery to this invocation. An app restart must never redirect an in-flight edit.
    const bound=readDesktopConnection(path);
    return async payload=>{
      const info=await bound;
      if(info.deskId!==deskId)throw Error('Unknown desktop deskId. Read desk_connections; no other desk was selected.');
      return send(info,payload);
    };
  };
}
export async function desktopConnections(path=desktopConnectionPath()){
  try{
    const info=await readDesktopConnection(path),request:DeskRequest=payload=>send(info,payload);
    const [summary,settings]=await Promise.all([request({method:'summary'}),request({method:'settings'})]) as Record<string,unknown>[];
    return{desks:[{deskId:info.deskId,name:summary.name,sessionId:summary.sessionId,revision:summary.revision,background:settings.background,connected:true}]};
  }catch{return{desks:[],message:'Open Tabletop Desktop before connecting. No browser was opened.'};}
}
