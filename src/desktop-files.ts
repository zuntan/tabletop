import {native} from './desktop-host';
import {nativeModalReady,clearNativeModal} from './native-message-box';
import {randomUuid} from './portable-crypto';
import {t} from './i18n';
import {bytesDataUrl,dataBytes} from './binary-envelope';
import {MAX_DESK_BYTES,TRANSFER_CHUNK_BYTES} from './data-limits';
export type DesktopFileChoice={path:string;overwriteConfirmed:boolean};
export async function pickDesktopFile(kind:'save'|'open',suggested:string,title:string,tabletopOnly=false):Promise<DesktopFileChoice|null>{
 const id=randomUuid();await nativeModalReady;
 try{return await native().core.invoke('desktop_file_choose',{request:{id,kind,suggested,title,tabletopOnly,accept:t(kind==='save'?'files:save':'files:open'),cancel:t('files:cancel')}});}
 finally{clearNativeModal(id);}
}
export function createDesktopFileHost(base:()=>string,validatePath:(path:string,sessionId:string)=>void=()=>{},beforeCommit?:()=>Promise<void>){
 const io=<T=any>(operation:unknown)=>native().core.invoke<T>('desktop_file_io',{operation});
 return async(request:any)=>{
  let id:string|undefined;
  try{
   if(request.action==='save'){
    if(!(request.bytes instanceof Uint8Array)||!request.bytes.length||request.bytes.length>MAX_DESK_BYTES)throw Error('Invalid desk archive size');
    const start=await io({action:request.pdf?'beginPdf':'beginSave',path:request.path,overwrite:request.overwrite,total:request.bytes.length});id=start.id;validatePath(start.path,request.sessionId);
    for(let offset=0;offset<request.bytes.length;offset+=TRANSFER_CHUNK_BYTES){const data=bytesDataUrl(request.bytes.subarray(offset,offset+TRANSFER_CHUNK_BYTES)).split(',')[1];await io({action:'write',id,data});}
    if(beforeCommit)await beforeCommit();
    const result=await io({action:'commit',id});id=undefined;return result;
   }
   if(request.action==='load'){
    const start=await io({action:'beginRead',path:request.path,base:base()});id=start.id;validatePath(start.path,request.sessionId);
    if(!Number.isSafeInteger(start.total)||start.total<1||start.total>MAX_DESK_BYTES)throw Error('Invalid desk archive size');
    const bytes=new Uint8Array(start.total);let offset=0;
    while(offset<bytes.length){const chunk=dataBytes((await io({action:'read',id})).data);if(!chunk.length||chunk.length>TRANSFER_CHUNK_BYTES||offset+chunk.length>bytes.length)throw Error('Invalid file chunk');bytes.set(chunk,offset);offset+=chunk.length;}
    await io({action:'finishRead',id});id=undefined;return {path:start.path,bytes,missingAssets:[]};
   }
   throw Error('Unexpected desktop file operation');
  }catch(error){throw error instanceof Error?error:new Error(String(error));}
  finally{if(id)await io({action:'abort',id}).catch(()=>{});}
 };
}
