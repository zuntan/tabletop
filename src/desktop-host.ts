/** Native lifecycle and OS compatibility only. Editing and drawing stay shared. */
import {installDesktopTextInput} from './desktop-text-input';
import {clipboardEventContent,readClipboardContent,type ClipboardContent} from './clipboard';
import {partClipboardToken} from './clipboard-transfer';

export async function desktopPasteContent(eventContent:ClipboardContent):Promise<ClipboardContent>{
  if(eventContent.files.length||partClipboardToken(eventContent.token,eventContent.html))return eventContent;
  try{
    const content=await readClipboardContent();
    return content.files.length||!eventContent.text&&!eventContent.html?content:eventContent;
  }catch(error){
    if(eventContent.text||eventContent.html)return eventContent;
    throw error;
  }
}

// WebKitGTK can return an empty ClipboardItem for a shape whose only content
// is our HTML marker. Capture the native paste synchronously on a toolbar click.
export async function desktopToolbarClipboard():Promise<ClipboardContent>{
  let content:ClipboardContent|undefined;
  const capture=(event:ClipboardEvent)=>{
    event.preventDefault();
    event.stopImmediatePropagation();
    if(event.clipboardData)content=clipboardEventContent(event.clipboardData);
  };
  window.addEventListener('paste',capture,true);
  try{document.execCommand('paste');}catch{/* Other WebViews can restrict this command. */}
  finally{window.removeEventListener('paste',capture,true);}
  return content?desktopPasteContent(content):readClipboardContent();
}
type NativeApi={
  core:{invoke<T>(command:string,args?:Record<string,unknown>|Uint8Array,options?:{headers:Record<string,string>}):Promise<T>};
  event:{listen<T>(event:string,callback:(event:{payload:T})=>void):Promise<()=>void>};
};
export function native():NativeApi{
  const api=(window as Window&{__TAURI__?:NativeApi}).__TAURI__;
  if(!api)throw Error('The desktop host is unavailable');
  return api;
}
export async function startDesktopHost(options:{
  ready:(platform:string)=>void;canClose:()=>Promise<boolean>;setClosing:(closing:boolean)=>void;
  beforeClose?:()=>Promise<unknown>;report:(error:unknown)=>void;context?:()=>unknown
}){
  const api=native();let closing=false;
  await api.event.listen('desktop-close-requested',()=>{
    if(closing)return;closing=true;
    void options.canClose().then(async approved=>{
      if(!approved)return;
      // No edits may land after the last unsaved-change check, even when
      // flushing preferences or writing the window layout takes time.
      options.setClosing(true);
      try{
        const layout=await options.beforeClose?.();
        await api.core.invoke('desktop_close',{layout});
      }catch(error){options.setClosing(false);throw error;}
    })
      .catch(options.report).finally(()=>{closing=false;});
  });
  const info=await api.core.invoke<{platform:string}>('desktop_ready');
  if(info.platform==='linux')installDesktopTextInput(document,options.report,options.context);
  options.ready(info.platform);
}

export const openDesktopDialog=(title:string,data:unknown)=>native().core.invoke('desktop_modal_open',{language:document.documentElement.lang,title,data});
export const onDesktopModalClosed=async(callback:(value:unknown)=>void)=>native().event.listen('desktop-modal-closed',event=>callback(event.payload));
