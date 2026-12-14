import {createIcon} from './icons';
export type PlacementMenuItem={id:string;label:string;options:{id:string;label:string;selected?:boolean;disabled?:boolean;action:()=>void}[]};

/** A two-level menu in one top-layer popover; native select popups are not involved. */
export function createPlacementMenu(root:HTMLElement){
 root.classList.add('panel-placement-menu');root.setAttribute('role','menu');
 let parent:HTMLButtonElement|undefined,submenu:HTMLElement|undefined;
 const parents=()=>[...root.querySelectorAll<HTMLButtonElement>(':scope > [data-menu-group]')];
 function closeSubmenu(focus=false){if(parent){parent.setAttribute('aria-expanded','false');if(focus)parent.focus();}if(submenu)submenu.hidden=true;parent=undefined;submenu=undefined;}
 function open(button:HTMLButtonElement,focus=false){
  if(parent!==button)closeSubmenu();parent=button;submenu=root.querySelector<HTMLElement>(`[data-submenu="${button.dataset.menuGroup}"]`)!;
  submenu.hidden=false;button.setAttribute('aria-expanded','true');
  const anchor=button.getBoundingClientRect(),box=submenu.getBoundingClientRect();
  const left=anchor.right+box.width+4<=innerWidth?anchor.right:anchor.left-box.width;
  submenu.style.left=`${Math.max(4,left)}px`;submenu.style.top=`${Math.max(4,Math.min(anchor.top,innerHeight-box.height-4))}px`;
  if(focus)submenu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
 }
 root.addEventListener('keydown',event=>{
  const target=event.target as HTMLElement;const top=target.closest<HTMLButtonElement>('[data-menu-group]');
  if(event.key==='ArrowRight'&&top){event.preventDefault();event.stopPropagation();open(top,true);return;}
  if(event.key==='ArrowLeft'||event.key==='Escape'){
   if(parent){event.preventDefault();event.stopPropagation();closeSubmenu(true);}return;
  }
  const options=top?parents():[...(submenu?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[])];
  const index=options.indexOf(target as HTMLButtonElement);if(index<0)return;
  const next=event.key==='ArrowDown'?(index+1)%options.length:event.key==='ArrowUp'?(index+options.length-1)%options.length:event.key==='Home'?0:event.key==='End'?options.length-1:-1;
  if(next<0)return;event.preventDefault();event.stopPropagation();options[next].focus();if(top&&parent)open(options[next]);
 });
 root.addEventListener('toggle',()=>{if(!root.matches(':popover-open'))closeSubmenu();});
 return {
  position(anchor:HTMLElement){const r=anchor.getBoundingClientRect();root.style.inset='auto';root.style.left=`${Math.max(4,Math.min(r.right-180,innerWidth-184))}px`;root.style.top=`${Math.max(4,Math.min(r.bottom+2,innerHeight-116))}px`;},
  setItems(items:PlacementMenuItem[]){
   closeSubmenu();root.replaceChildren();
   for(const item of items){
    const button=document.createElement('button');button.type='button';button.dataset.menuGroup=item.id;button.setAttribute('role','menuitem');button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');
    const label=document.createElement('span');label.textContent=item.label;
    const chevron=createIcon('chevron-down',12);chevron.style.transform='rotate(-90deg)';button.append(label,chevron);
    const child=document.createElement('div');child.className='panel-placement-submenu';child.dataset.submenu=item.id;child.id=`${root.id}-${item.id}`;button.setAttribute('aria-controls',child.id);child.setAttribute('role','menu');child.setAttribute('aria-label',item.label);child.hidden=true;
    for(const option of item.options){const b=document.createElement('button');b.type='button';b.dataset.menuPanel=item.id;b.dataset.menuAction=option.id;b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(!!option.selected));b.textContent=option.label;b.disabled=!!option.disabled;b.onclick=()=>{root.hidePopover();option.action();};child.append(b);}
    button.onclick=()=>open(button,true);button.onpointerenter=()=>open(button);root.append(button,child);
   }
  }
 };
}

/** Flat placement list for an independently docked tool panel. */
export function createPlacementList(root:HTMLElement){
 root.classList.add('panel-placement-list');root.setAttribute('role','menu');
 let count=0;
 root.addEventListener('keydown',event=>{const buttons=[...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];const index=buttons.indexOf(event.target as HTMLButtonElement);if(index<0)return;const next=event.key==='ArrowDown'?(index+1)%buttons.length:event.key==='ArrowUp'?(index+buttons.length-1)%buttons.length:event.key==='Home'?0:event.key==='End'?buttons.length-1:-1;if(next<0)return;event.preventDefault();event.stopPropagation();buttons[next].focus();});
 return {
  setOptions(options:PlacementMenuItem['options']){count=options.length;root.replaceChildren(...options.map(option=>{const b=document.createElement('button');b.type='button';b.dataset.toolPlacement=option.id;b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(!!option.selected));b.textContent=option.label;b.disabled=!!option.disabled;b.onclick=()=>{root.hidePopover();option.action();};return b;}));},
  position(anchor:HTMLElement){const r=anchor.getBoundingClientRect();root.style.left=`${Math.max(4,Math.min(r.right-172,innerWidth-176))}px`;root.style.top=`${Math.max(4,Math.min(r.bottom+2,innerHeight-(count*30+10)-4))}px`;}
 };
}
