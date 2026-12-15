import {t} from './i18n';
import {desktopMode} from './runtime-mode';
import {native} from './desktop-host';
import {randomUuid} from './portable-crypto';
export type NativeChoice={value:string;label:string;danger?:boolean};
let active:string|undefined;const cancelledIds=new Set<string>();
export const nativeConfirmationActive=()=>active!==undefined;
export const nativeModalReady=desktopMode?native().event.listen<{id:string;active:boolean}>('desktop-message-box-state',e=>{if(e.payload.active){active=e.payload.id;if(cancelledIds.has(active))void native().core.invoke('desktop_message_box_cancel',{id:active}).catch(()=>{});}else if(active===e.payload.id)active=undefined;}):Promise.resolve();
/** Keep cancellation pending until the native window has actually closed. */
export async function nativeChoiceDialog<T extends string>(options:{title:string;message:string;choices:readonly NativeChoice[];cancel:T},register:(cancel:()=>void)=>void):Promise<T>{
 const id=randomUuid(),previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
 let cancelled=false;
 register(()=>{cancelled=true;cancelledIds.add(id);void native().core.invoke('desktop_message_box_cancel',{id}).catch(()=>{});});
 try{await nativeModalReady;if(cancelled)return options.cancel;const result=await native().core.invoke<string>('desktop_message_box',{request:{id,...options}});return !cancelled&&options.choices.some(c=>c.value===result)?result as T:options.cancel;}
 catch(error){console.error('Native confirmation failed',error);const status=document.querySelector<HTMLElement>('#floating-panel-status,#message');if(status){status.removeAttribute('data-i18n');status.textContent=t('desktop:confirmationFailed');status.hidden=false;status.classList.add('error');}return options.cancel;}
 finally{cancelledIds.delete(id);if(active===id)active=undefined;if(previous?.isConnected&&!previous.matches(':disabled')&&previous.getClientRects().length)previous.focus({preventScroll:true});}
}

export function clearNativeModal(id:string){if(active===id)active=undefined;}
