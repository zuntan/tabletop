import {previewTitle} from './preview-labels';
import {native} from './desktop-host';
import {getUiLanguage,t} from './i18n';
import {randomUuid} from './portable-crypto';
import {bytesDataUrl} from './binary-envelope';
import {TRANSFER_CHUNK_BYTES} from './data-limits';
export type PreviewFormat='pdf'|'png'|'svg'|'jpg'|'gif'|'webp';
export async function openDesktopExport(result:Promise<{bytes:Uint8Array;png:Uint8Array;name:string;revision:number;webCount:number}>,format:PreviewFormat){
 const snapshot=await result,id=randomUuid(),api=native();let opened=false;
 const upload=(operation:unknown)=>api.core.invoke('desktop_preview_upload',{operation});
 try{
  await upload({action:'begin',id,title:previewTitle(snapshot.name||t('controls:untitled')),format,revision:snapshot.revision,size:snapshot.bytes.length,png_size:format==='pdf'?snapshot.png.length:0});
  for(const [image,bytes]of [[false,snapshot.bytes],...(format==='pdf'?[[true,snapshot.png]]:[])] as [boolean,Uint8Array][]){
   for(let offset=0;offset<bytes.length;offset+=TRANSFER_CHUNK_BYTES)await upload({action:'write',id,image,data:bytesDataUrl(bytes.subarray(offset,offset+TRANSFER_CHUNK_BYTES)).split(',')[1]});
  }
  await upload({action:'open',id,language:getUiLanguage()});opened=true;
  return {revision:snapshot.revision,webCount:snapshot.webCount};
 }finally{if(!opened)await upload({action:'abort',id}).catch(()=>{});}
}
