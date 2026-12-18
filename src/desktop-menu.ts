import {native} from './desktop-host';
import {getUiLanguage,t} from './i18n';
import {randomUuid} from './portable-crypto';
import {createIcon} from './icons';
import {DeskFileHistory} from './desk-file-history';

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
   const {action,items,...props}=entry;
   return {...props,id:action?actions.push(action)-1:undefined,items:items?.map(convert)};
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
export function recentItems(history:DeskFileHistory,links:boolean,choose:(path:string)=>unknown):Item[]{
 const paths=history.list().map(e=>e.path).filter(p=>!links||p.endsWith('.tabletop')).slice(0,10);
 const parts=paths.map(p=>p.split(/[\\/]/));
 return paths.map((path,i)=>{
   let depth=1;
   const suffix=(j:number)=>parts[j].slice(-depth).join('/');
   while(depth<parts[i].length&&paths.some((_,j)=>i!==j&&suffix(i)===suffix(j)))depth++;
   return {text:suffix(i),action:()=>choose(path)};
 });
}
export function linkOptions(link:HTMLButtonElement,place:(path?:string)=>unknown,report:(e:unknown)=>void){
 const group=document.createElement('span');group.className='desktop-link-group';
 const button=document.createElement('button');button.type='button';button.id='desk-link-options';
 button.append(createIcon('chevron-down',12));button.title=t('files:addLink');button.setAttribute('aria-label',button.title);
 link.before(group);group.append(link,button);
 bindPopup(button,()=>{
   const recent=recentItems(new DeskFileHistory(localStorage),true,place);
   return [{text:tr('URLリンク','URL link'),action:()=>link.click()},{text:t('files:addLink'),items:[
     ...recent,...(recent.length?[null]:[]),{text:tr('ファイルから選択…','Choose file…'),action:()=>place()}
   ]}];
 },report);
}
