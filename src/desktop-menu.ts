import {uiStorage} from './ui-storage';
import {native} from './desktop-host';
import {getUiLanguage,t} from './i18n';
import {uiAttribute} from './i18n/dom';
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
export function recentItems(history:DeskFileHistory,links:boolean,choose:(path:string)=>unknown){
 const paths=history.list().map(e=>e.path).filter(p=>!links||p.endsWith('.tabletop')).slice(0,10);
 const parts=paths.map(p=>p.split(/[\\/]/));
 return paths.map((path,i)=>{
   let depth=1;
   const suffix=(j:number)=>parts[j].slice(-depth).join('/');
   while(depth<parts[i].length&&paths.some((_,j)=>i!==j&&suffix(i)===suffix(j)))depth++;
   return {text:suffix(i),path,action:()=>choose(path)};
 });
}
export function linkOptions(link:HTMLButtonElement,place:(path?:string)=>unknown,report:(e:unknown)=>void){
 const group=document.createElement('span');group.className='desktop-link-group';
 const button=document.createElement('button');button.type='button';button.id='desk-link-options';
 button.append(createIcon('chevron-down',12));
 for(const attr of ['title','aria-label'] as const)uiAttribute(button,attr,'files:addLink');
 link.before(group);group.append(link,button);
 const menu=document.createElement('div'),desks=document.createElement('div');
 menu.id='desk-link-menu';menu.popover='auto';desks.id='desk-link-files';desks.hidden=true;
 for(const panel of [menu,desks]){
   panel.setAttribute('role','menu');uiAttribute(panel,'aria-label','files:addLink');
 }
 document.body.append(menu);button.popoverTargetElement=menu;
 function item(id:string,action:()=>void){
   const b=document.createElement('button');b.type='button';b.dataset.linkChoice=id;
   b.setAttribute('role','menuitem');b.onclick=action;return b;
 }
 function run(action:()=>unknown){
   menu.hidePopover();
   void Promise.resolve().then(action).catch(report);
 }
 const url=item('url',()=>run(()=>link.click()));
 const desk=item('desk',()=>openDesks(true));
 const arrow=createIcon('chevron-down',12);
 for(const [trigger,panel] of [[button,menu],[desk,desks]] as const){
   trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded','false');
   trigger.setAttribute('aria-controls',panel.id);
 }
 menu.append(url,desk,desks);
 const back=item('back',()=>closeDesks(true));
 const file=item('file',()=>run(()=>place()));
 const history=document.createElement('div');history.id='desk-link-history';
 desks.append(back,history,file);
 const clamp=(n:number,max:number)=>Math.max(4,Math.min(n,max-4));
 function position(){
   const anchor=group.getBoundingClientRect(),height=menu.offsetHeight;
   const y=anchor.bottom+6+height<=innerHeight-4?anchor.bottom+6:anchor.top-height-6;
   menu.style.left=clamp(anchor.left,innerWidth-menu.offsetWidth)+'px';
   menu.style.top=clamp(y,innerHeight-height)+'px';
   const box=desk.getBoundingClientRect();
   const right=innerWidth-box.right-4,left=box.left-4;
   // In a narrow floating toolbar, open the second level in place with a back button.
   back.hidden=Math.max(left,right)>=180;
   const flip=back.hidden&&right<180;
   arrow.style.transform=flip?'rotate(90deg)':'rotate(-90deg)';
   if(desks.hidden)return;
   desks.style.maxWidth=Math.min(320,back.hidden?(flip?left:right):innerWidth-8)+'px';
   const x=back.hidden?(flip?box.left-desks.offsetWidth:box.right):menu.offsetLeft;
   desks.style.left=clamp(x,innerWidth-desks.offsetWidth)+'px';
   desks.style.top=clamp(back.hidden?box.top:menu.offsetTop,innerHeight-desks.offsetHeight)+'px';
 }
 function openDesks(focus:boolean){
   if(!back.hidden&&!focus)return;
   desks.hidden=false;desk.setAttribute('aria-expanded','true');position();
   if(focus)(history.querySelector('button')??file).focus();
 }
 function closeDesks(focus=false){
   desks.hidden=true;desk.setAttribute('aria-expanded','false');
   if(focus)desk.focus();
 }
 desk.onpointerenter=e=>{if(e.pointerType==='mouse')openDesks(false);};
 url.onpointerenter=()=>closeDesks();
 menu.addEventListener('beforetoggle',e=>{
   const open=(e as ToggleEvent).newState==='open';
   button.setAttribute('aria-expanded',String(open));closeDesks();
   if(!open)return;
   url.replaceChildren(createIcon('world'),tr('URLリンク','URL link'));
   desk.replaceChildren(createIcon('link'),t('files:addLink'),arrow);
   back.replaceChildren(createIcon('chevron-down',12),tr('戻る','Back'));
   file.replaceChildren(createIcon('folder-open'),tr('ファイルから選択…','Choose file…'));
   history.replaceChildren();
   for(const recent of recentItems(new DeskFileHistory(uiStorage()),true,place)){
     const entry=item('recent',()=>run(recent.action)),label=document.createElement('span');
     entry.title=recent.path;label.textContent=recent.text;entry.append(label);history.append(entry);
   }
 });
 menu.addEventListener('toggle',()=>{
   if(menu.matches(':popover-open')){
     position();window.addEventListener('resize',position);
     if(!menu.contains(document.activeElement))button.focus({preventScroll:true});
   }
   else window.removeEventListener('resize',position);
 });
 function dismiss(){
   if(!desks.hidden)closeDesks(true);
   else{menu.hidePopover();button.focus();}
 }
 button.onkeydown=e=>{
   if(e.key==='Escape'&&menu.matches(':popover-open')){
     e.preventDefault();e.stopPropagation();dismiss();return;
   }
   if(e.code==='Space')e.stopPropagation();
   if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
   e.preventDefault();e.stopPropagation();
   if(!menu.matches(':popover-open'))menu.showPopover();
   (e.key==='ArrowDown'?url:desk).focus();
 };
 menu.onkeydown=e=>{
   e.stopPropagation();
   if(e.key==='Escape'||e.key==='ArrowLeft'){
     e.preventDefault();dismiss();
   }else if(e.key==='ArrowRight'&&e.target===desk){e.preventDefault();openDesks(true);}
   else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
     e.preventDefault();
     const sub=desks.contains(e.target as Node);
     if(!sub)closeDesks();
     const items=sub?[...desks.querySelectorAll<HTMLButtonElement>('button:not([hidden])')]:[url,desk];
     const i=items.indexOf(e.target as HTMLButtonElement),n=items.length;
     items[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowDown'?1:n-1))%n].focus();
   }
 };
}
