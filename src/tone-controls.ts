import type {Desk,Operation} from './model';
import {toneIds,toneTarget,knownTone,type ToneId} from './tones';
import {toneSwatch} from './tone-drawing';
import {propertyEditable} from './property-selection';
import {t,languageChangeEvent} from './i18n';
import './tone.css';

export function createToneControls(desk:Desk,toolbar:HTMLElement,properties:HTMLElement,apply:(ops:Operation[])=>void){
 const panel=document.createElement('div');panel.id='tone-palette';panel.className='tone-palette';panel.popover='auto';panel.setAttribute('role','group');document.body.append(panel);
 const buttons=new Map<ToneId,HTMLButtonElement>();
 const selected=()=>desk.selected().map(id=>desk.get(id));
 const eligible=()=>{const objects=selected(),scene=desk.snapshot();return objects.filter(o=>toneTarget(o)&&propertyEditable(o,'tone',scene,objects.length>1));};
 const ids=()=>desk.selected().join('\0');let opened='',invoker:'toolbar'|'properties'='toolbar';
 const controls=[['toolbar',toolbar],['properties',properties]].map(([place,container])=>{
  const parent=(container as HTMLElement).querySelector<HTMLElement>('[data-color-role$="fill"]')!.closest<HTMLElement>('.color-control')!;
  const trigger=document.createElement('button');trigger.type='button';trigger.id=`${place}-tone`;trigger.className='tone-trigger';
  trigger.setAttribute('aria-haspopup','true');trigger.setAttribute('aria-controls',panel.id);trigger.setAttribute('aria-expanded','false');
  const preview=document.createElement('span');preview.className='tone-trigger-preview';preview.setAttribute('aria-hidden','true');
  const caption=document.createElement('span');caption.className='tool-caption';trigger.append(preview,caption);
  parent.classList.add('tone-color-row');parent.append(trigger);
  trigger.onclick=()=>{
   if(panel.matches(':popover-open')&&invoker===place){panel.hidePopover();return;}
   if(panel.matches(':popover-open'))panel.hidePopover();
   invoker=place as typeof invoker;opened=ids();update();panel.showPopover();position();
  };
  return{place,trigger,preview,caption};
 });
 function position(){
  const trigger=controls.find(c=>c.place===invoker)!.trigger,r=trigger.getBoundingClientRect();
  panel.style.left=`${Math.max(8,Math.min(r.left,innerWidth-panel.offsetWidth-8))}px`;
  panel.style.top=`${Math.max(8,Math.min(r.bottom+5,innerHeight-panel.offsetHeight-8))}px`;
 }
 function current(){const objects=eligible();return objects.length?[...new Set(objects.map(o=>o.tone??'none'))]:[desk.settingsSnapshot().defaults.tone??'none'];}
 for(const id of toneIds){
  const button=document.createElement('button');button.type='button';button.dataset.tone=id;button.append(toneSwatch(id));
  button.onclick=()=>{
   if(opened!==ids()){panel.hidePopover();return;}
   const targets=eligible();
   if(invoker==='properties'&&(!targets.length||targets.length!==selected().length))return;
   const ops:Operation[]=targets.map(o=>({kind:'update',id:o.id,patch:{tone:id}}));
   if(invoker==='toolbar')ops.unshift({kind:'defaults_update',patch:{tone:id}});
   if(ops.length)apply(ops);
  };
  panel.append(button);buttons.set(id,button);
 }
 function update(){
  const objects=selected(),targets=eligible(),values=current(),value=values.length===1?values[0]:'mixed';
  for(const {place,trigger,preview,caption} of controls){
   const usable=place==='toolbar'?(!objects.length||targets.length>0):objects.length>0&&targets.length===objects.length;
   trigger.hidden=place==='properties'&&!usable;trigger.disabled=!usable;
   trigger.dataset.tone=value;caption.textContent=t('paint:tone');
   const label=value==='mixed'?t('paint:toneMixed'):knownTone(value)?t(`paint:tones.${value}`):t('paint:toneUnknown');
   trigger.title=`${t('paint:tone')}: ${label}`;trigger.setAttribute('aria-label',trigger.title);
   preview.replaceChildren();preview.classList.toggle('mixed',value==='mixed');
   if(knownTone(value))preview.append(toneSwatch(value));else preview.textContent=value==='mixed'?'—':'?';
  }
  panel.setAttribute('aria-label',t('paint:tone'));
  for(const [id,button] of buttons){const name=t(`paint:tones.${id}`);button.title=name;button.setAttribute('aria-label',name);button.setAttribute('aria-pressed',String(value===id));}
  if(panel.matches(':popover-open')&&(opened!==ids()||controls.find(c=>c.place===invoker)!.trigger.disabled))panel.hidePopover();
 }
 panel.addEventListener('toggle',()=>{for(const c of controls)c.trigger.setAttribute('aria-expanded',String(panel.matches(':popover-open')&&c.place===invoker));});
 panel.addEventListener('keydown',e=>e.stopPropagation());
 for(const c of controls)c.trigger.addEventListener('keydown',e=>e.stopPropagation());
 window.addEventListener('resize',()=>{if(panel.matches(':popover-open'))position();});
 document.addEventListener(languageChangeEvent,update);update();return{update};
}
