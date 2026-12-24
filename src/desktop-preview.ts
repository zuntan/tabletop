import {installContextMenu} from './desktop-context-menu';
import {initializePreferences,watchStyle} from "./desktop-preferences";
await initializePreferences();watchStyle();
import {previewFilename} from './preview-labels';
import {native} from './desktop-host';
import {createIcon} from './icons';
import {t,isUiLanguage,setUiLanguage} from './i18n';
import {dataBytes} from './binary-envelope';
import {randomUuid} from './portable-crypto';
import {nativeModalReady,clearNativeModal,nativeConfirmationActive} from './native-message-box';
import type {PreviewFormat} from './desktop-export';
import './desktop-preview.css';
const language=new URLSearchParams(location.search).get('language');if(isUiLanguage(language))await setUiLanguage(language);
const root=document.querySelector('#preview')!;
root.innerHTML=`<main id="preview-viewport"><div id="preview-stage"><img id="preview-image" alt=""></div></main><footer><span id="preview-status" role="status"></span><div id="preview-controls" role="toolbar"><button id="preview-copy"></button><button id="preview-save"></button><button id="preview-external"></button><button id="preview-minus"></button><span id="preview-zoom"></span><button id="preview-plus"></button><button id="preview-fit"></button><button id="preview-actual">100%</button></div></footer>`;
const element=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T;
element('preview-controls').setAttribute('aria-label',t('desktop:previewControls'));
for(const [id,key,icon]of [['copy','previewCopy','clipboard'],['save','previewSave','device-floppy'],['external','previewExternal','arrow-up-right'],['fit','previewFit','maximize']] as const){const button=element('preview-'+id),label=t(`desktop:${key}` as const);button.replaceChildren(createIcon(icon,16));button.title=label;button.setAttribute('aria-label',label);}
for(const [id,key,icon]of [['minus','zoomOut','minus'],['plus','zoomIn','plus']] as const){const button=element('preview-'+id),label=t(`shell:${key}` as const);button.replaceChildren(createIcon(icon,16));button.title=label;button.setAttribute('aria-label',label);}
element('preview-actual').title=t('desktop:previewActual');element('preview-actual').setAttribute('aria-label',t('desktop:previewActual'));

const status=element('preview-status'),api=native(),view=element('preview-viewport'),stage=element('preview-stage'),image=element<HTMLImageElement>('preview-image');
let blob:Blob,format:PreviewFormat,name='',busy=false,zoom=1,fit=true;
let statusTimer:ReturnType<typeof setTimeout>|undefined;
const imageSize=()=>`${image.naturalWidth} × ${image.naturalHeight}`;
const report=(message:string,error=false,temporary=false)=>{
 clearTimeout(statusTimer);status.textContent=message;status.title=message;status.classList.toggle('error',error);
 if(temporary&&!error)statusTimer=setTimeout(()=>report(imageSize()),3000);
};
async function operation(action:()=>Promise<void>){if(busy||nativeConfirmationActive())return;busy=true;for(const b of root.querySelectorAll<HTMLButtonElement>('button'))b.disabled=true;try{await action();}catch(error){report(String(error instanceof Error?error.message:error),true);}finally{busy=false;for(const b of root.querySelectorAll<HTMLButtonElement>('button'))b.disabled=false;}}
function resize(){if(!image.naturalWidth)return;if(fit)zoom=Math.min(1,(view.clientWidth-24)/image.naturalWidth,(view.clientHeight-24)/image.naturalHeight);zoom=Math.max(.01,Math.min(8,zoom));const width=Math.round(image.naturalWidth*zoom),height=Math.round(image.naturalHeight*zoom);image.style.width=width+'px';image.style.height=height+'px';stage.style.width=width+'px';stage.style.height=height+'px';element('preview-zoom').textContent=Math.round(zoom*100)+'%';}
element('preview-minus').onclick=()=>{fit=false;zoom/=1.2;resize();};element('preview-plus').onclick=()=>{fit=false;zoom*=1.2;resize();};element('preview-fit').onclick=()=>{fit=true;resize();};element('preview-actual').onclick=()=>{fit=false;zoom=1;resize();};new ResizeObserver(resize).observe(view);
async function copyPng(){
 const canvas=document.createElement('canvas'),scale=Math.min(1,8192/Math.max(image.naturalWidth,image.naturalHeight),Math.sqrt(32_000_000/(image.naturalWidth*image.naturalHeight)));
 canvas.width=Math.max(1,Math.floor(image.naturalWidth*scale));canvas.height=Math.max(1,Math.floor(image.naturalHeight*scale));const context=canvas.getContext('2d');if(!context)throw Error(t('messages:clipboardUnavailable'));context.drawImage(image,0,0,canvas.width,canvas.height);
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error(t('creation:imageFailed'))),'image/png'));
}
element('preview-copy').onclick=()=>void operation(async()=>{if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error(t('messages:clipboardUnavailable'));const content=blob.type==='image/png'?Promise.resolve(blob):copyPng();await navigator.clipboard.write([new ClipboardItem({'image/png':content})]);report(t('desktop:previewCopied'),false,true);});
element('preview-save').onclick=()=>void operation(async()=>{
 const id=randomUuid();await nativeModalReady;let choice:{path:string;grant:string}|null;
 try{choice=await api.core.invoke('desktop_file_choose',{request:{id,kind:'save',title:t('desktop:previewSave'),suggested:previewFilename(name,format),extension:format,accept:t('files:save'),cancel:t('files:cancel')}});}finally{clearNativeModal(id);}
 if(!choice)return;const path=await api.core.invoke<string>('desktop_preview_save',{grant:choice.grant});
 report(t('files:saved',{path}),false,true);
});
void api.event.listen('desktop-external-failed',()=>report(t('desktop:externalLaunchFailed'),true)).catch(error=>report(String(error),true));
element('preview-external').onclick=()=>void operation(async()=>{report(t('desktop:previewExternalStarting'));await api.core.invoke('desktop_preview_external');if(!status.classList.contains('error'))report(t('desktop:previewExternalOpened'),false,true);});
async function load(){
 report(t('desktop:previewLoading'));for(const b of root.querySelectorAll<HTMLButtonElement>('button'))b.disabled=true;
 const first=await api.core.invoke<any>('desktop_preview_read',{offset:0});if(!Number.isSafeInteger(first.size)||first.size<1||first.size>128_000_000)throw Error('Invalid preview size');const bytes=new Uint8Array(first.size);let offset=0,part=first;
 while(offset<bytes.length){const chunk=dataBytes(part.data);if(!chunk.length||chunk.length>1_000_000||offset+chunk.length>bytes.length)throw Error('Invalid preview chunk');bytes.set(chunk,offset);offset+=chunk.length;if(offset<bytes.length)part=await api.core.invoke('desktop_preview_read',{offset});}
 format=first.format;name=first.title;const title=`${name} — ${format.toUpperCase()} · r${first.revision}`;document.title=title;image.alt=title;
 blob=new Blob([bytes.buffer],{type:first.mime??'image/png'});const url=URL.createObjectURL(blob);image.src=url;try{await image.decode();}finally{URL.revokeObjectURL(url);}resize();for(const b of root.querySelectorAll<HTMLButtonElement>('button'))b.disabled=false;report(imageSize());document.body.dataset.previewReady='true';
}
void load().catch(error=>report(String(error),true));

document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&['s','c'].includes(event.key.toLowerCase())){event.preventDefault();element<HTMLButtonElement>(event.key.toLowerCase()==='s'?'preview-save':'preview-copy').click();}});

installContextMenu(error=>report(String(error),true));
