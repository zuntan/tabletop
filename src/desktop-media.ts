import type {DeskObject} from './model';
import {renderMermaid} from './mermaid-card';
import {renderWireloom} from './wireloom-card';
import {renderQrCode} from './qr-code';
import {doodleSource} from './doodle-values';
import {getUiLanguage,t} from './i18n';
import {openDesktopExport,type PreviewFormat} from './desktop-export';
import {checkAssetBytes} from './data-limits';
import {dataBytes} from './binary-envelope';

async function original(object:DeskObject){
 if(object.type==='mermaid')return (await renderMermaid(object.mermaidSource??'')).src;
 if(object.type==='wireloom')return (await renderWireloom(object.wireloomSource??'')).src;
 if(object.type==='qrcode')return (await renderQrCode(object.qrText??'',getUiLanguage())).src;
 if(object.doodle)return doodleSource(object.doodle,object.width,Math.max(1,object.height-34));
 if(object.src)return object.src;throw Error(t('creation:noImage'));
}
async function sourceBytes(source:string){
 let bytes:Uint8Array,mime:string|undefined;
 if(source.startsWith('data:')){
  const comma=source.indexOf(',');if(comma<0)throw Error(t('creation:imageFailed'));const header=source.slice(0,comma);mime=header.slice(5).split(';')[0].toLowerCase();bytes=header.includes(';base64')?dataBytes(source):new TextEncoder().encode(decodeURIComponent(source.slice(comma+1)));checkAssetBytes(bytes.length);
 }else{
  const response=await fetch(source,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error(t('creation:imageFailed'));
  const reader=response.body?.getReader();if(!reader)throw Error(t('creation:imageFailed'));const chunks:Uint8Array[]=[];let length=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;checkAssetBytes(length);chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  bytes=new Uint8Array(length);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}mime=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
 }
 let format:PreviewFormat|undefined=({'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/svg+xml':'svg'} as Record<string,PreviewFormat>)[mime??''];
 // Imported URLs may omit a MIME type; sniff only the formats accepted by the native preview.
 if(!format){if(bytes[0]===0x89&&bytes[1]===0x50)format='png';else if(bytes[0]===0xff&&bytes[1]===0xd8)format='jpg';else if(new TextDecoder().decode(bytes.subarray(0,6)).startsWith('GIF8'))format='gif';else if(new TextDecoder().decode(bytes.subarray(0,12)).startsWith('RIFF'))format='webp';else if(new TextDecoder().decode(bytes.subarray(0,1024)).includes('<svg'))format='svg';}
 if(!format)throw Error(t('creation:imageFailed'));return {bytes,format};
}
export async function openDesktopMedia(object:DeskObject,revision:number){
 const captured=structuredClone(object),{bytes,format}=await sourceBytes(await original(captured));
 return openDesktopExport(Promise.resolve({bytes,png:bytes,name:captured.text||captured.type,revision,webCount:0}),format);
}
