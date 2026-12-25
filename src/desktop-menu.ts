import {getUiLanguage} from './i18n';
import {native} from './desktop-host';
import {randomUuid} from './portable-crypto';

export const tr=(ja:string,en:string)=>getUiLanguage()==='ja'?ja:en;
export type Item={text:string;checked?:boolean;enabled?:boolean;items?:Item[];action?:()=>unknown}|null;
let listener:Promise<()=>void>|undefined;
let active:{key:string;actions:(()=>unknown)[];report:(e:unknown)=>void}|undefined;
export async function popup(anchor:HTMLElement,entries:Item[],report:(e:unknown)=>void){
 const api=native();
 listener??=api.event.listen<[string,string]>('desktop-menu-choice',({payload:[key,id]})=>{
   if(!active||active.key!==key)return;
   const {actions,report}=active;active=undefined;
   void Promise.resolve().then(actions[Number(id)]).catch(report);
 });
 const key=randomUuid(),actions:(()=>unknown)[]=[];
 function convert(entry:Item):object{
   if(!entry)return {};
   const {action,items,text,checked,enabled}=entry;
   return {text,checked,enabled,id:action?actions.push(action)-1:undefined,items:items?.map(convert)};
 }
 await listener;
 const rect=anchor.getBoundingClientRect();
 active={key,actions,report};
 await api.core.invoke('desktop_popup',{key,x:rect.left,y:rect.bottom,items:entries.map(convert)});
}
export function bindPopup(button:HTMLButtonElement,items:()=>Item[],report:(e:unknown)=>void){
 button.popoverTargetElement=null;
 button.setAttribute('aria-haspopup','menu');
 button.removeAttribute('aria-controls');
 button.onclick=event=>{event.preventDefault();void popup(button,items(),report).catch(report);};
 button.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();e.stopImmediatePropagation();button.click();}},true);
}
