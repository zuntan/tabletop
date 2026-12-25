import {createIcon} from './icons';
import {t} from './i18n';
import {uiAttribute,uiText} from './i18n/dom';
import {recentItems} from './desk-link-menu';
import type {DeskFileHistory} from './desk-file-history';

const controls=(panel:HTMLElement)=>[...panel.querySelectorAll<HTMLButtonElement>(':scope > button:enabled:not([hidden])')];
const clamp=(value:number,max:number)=>Math.max(4,Math.min(value,max-4));

/** Popovers are in the top layer. Anchor to the actual header, including wrapped headers. */
export function headerMenu(trigger:HTMLButtonElement,menu:HTMLElement){
  trigger.popoverTargetElement=menu;
  trigger.setAttribute('aria-controls',menu.id);
  function position(){
    const r=trigger.getBoundingClientRect();
    menu.style.left=clamp(r.right-menu.offsetWidth,innerWidth-menu.offsetWidth)+'px';
    menu.style.top=clamp(r.bottom+5,innerHeight-menu.offsetHeight)+'px';
  }
  menu.addEventListener('toggle',()=>{
    const open=menu.matches(':popover-open');
    trigger.setAttribute('aria-expanded',String(open));
    if(open){position();window.addEventListener('resize',position);}
    else window.removeEventListener('resize',position);
  });
  trigger.addEventListener('keydown',event=>{
    // The trigger regains focus on dismissal. Let desk shortcuts work immediately.
    if(!menu.matches(':popover-open')&&event.key!=='ArrowDown'&&event.key!=='ArrowUp'&&event.code!=='Space'&&event.key!=='Enter')return;
    event.stopPropagation();
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      if(!menu.matches(':popover-open'))menu.showPopover();
      controls(menu).at(event.key==='ArrowDown'?0:-1)?.focus();
    }
  });
  menu.addEventListener('keydown',e=>navigate(e,menu,()=>{menu.hidePopover();trigger.focus();}));
  return position;
}

function navigate(e:KeyboardEvent,panel:HTMLElement,close:()=>void){
  e.stopPropagation();
  if(e.key==='Escape'){e.preventDefault();close();return;}
  if(e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement)return;
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  const buttons=controls(panel),i=buttons.indexOf(document.activeElement as HTMLButtonElement),n=buttons.length;
  if(!n)return;
  e.preventDefault();
  buttons[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowDown'?1:n-1))%n]?.focus();
}

/** Keep the ten quick-open paths separate from the complete, editable history. */
export function recentMenu(menu:HTMLElement,button:HTMLButtonElement,history:DeskFileHistory,open:(path:string)=>unknown,showAll:()=>void){
  const popup=document.createElement('div');
  popup.id='recent-desk-menu';popup.popover='auto';popup.setAttribute('role','menu');
  uiAttribute(popup,'aria-label','files:recent');
  menu.append(popup);
  button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-controls',popup.id);
  button.setAttribute('aria-expanded','false');
  const arrow=createIcon('chevron-down',12);
  const text=uiText(document.createElement('span'),'files:recent');
  button.removeAttribute('data-i18n');button.replaceChildren(text,arrow);
  const item=(run:()=>void)=>{
    const b=document.createElement('button');b.type='button';b.className='file-menu-item';b.setAttribute('role','menuitem');
    b.onclick=run;popup.append(b);return b;
  };
  const back=uiText(item(()=>hide(true)),'files:back');
  function position(){
    const r=menu.getBoundingClientRect();
    const left=r.left-4,right=innerWidth-r.right-4;
    const flip=left>right;
    back.hidden=Math.max(left,right)>=176;
    arrow.style.transform=flip&&back.hidden?'rotate(90deg)':'rotate(-90deg)';
    if(!popup.matches(':popover-open'))return;
    popup.style.maxWidth=(back.hidden?Math.max(left,right):innerWidth-8)+'px';
    const x=back.hidden?(flip?r.left-popup.offsetWidth+1:r.right-1):r.left;
    popup.style.left=clamp(x,innerWidth-popup.offsetWidth)+'px';
    popup.style.top=clamp(back.hidden?button.getBoundingClientRect().top-5:r.top,innerHeight-popup.offsetHeight)+'px';
  }
  function hide(focus=false){
    if(popup.matches(':popover-open'))popup.hidePopover();
    if(focus)button.focus();
  }
  function show(focus:boolean){
    if(!menu.matches(':popover-open'))return;
    position();
    if(!focus&&!back.hidden)return;
    if(!popup.matches(':popover-open')){
      popup.replaceChildren(back);
      for(const row of recentItems(history,false,open)){
        const entry=item(()=>{menu.hidePopover();row.action();});
        entry.title=row.path;entry.textContent=row.text;
      }
      const all=uiText(item(()=>{menu.hidePopover();showAll();}),'files:allRecent');
      all.id='recent-desks-all';
      popup.showPopover();position();
    }
    if(focus)controls(popup).find(b=>b!==back)?.focus();
  }
  menu.addEventListener('toggle',()=>{
    if(menu.matches(':popover-open')){position();window.addEventListener('resize',position);}
    else window.removeEventListener('resize',position);
  });
  menu.addEventListener('scroll',position);
  popup.addEventListener('beforetoggle',e=>button.setAttribute('aria-expanded',String((e as ToggleEvent).newState==='open')));
  button.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')show(false);});
  for(const node of controls(menu)){
    if(node===button)continue;
    node.addEventListener('pointerenter',()=>hide());
    node.addEventListener('focus',()=>hide());
  }
  button.onclick=()=>show(true);
  button.onkeydown=e=>{if(e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();show(true);}};
  popup.onkeydown=e=>{
    if(e.key==='ArrowLeft'){e.preventDefault();e.stopPropagation();hide(true);}
    else navigate(e,popup,()=>hide(true));
  };
}
