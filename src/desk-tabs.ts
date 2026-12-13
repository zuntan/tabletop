import type {DeskSession} from './desk-sessions';
import {createIcon} from './icons';
import {t,languageChangeEvent} from './i18n';

/** The strip owns no document state. All toolbar/panel DOM stays shared. */
export function createDeskTabs(app:HTMLElement,hooks:{sessions:()=>DeskSession[];active:()=>DeskSession;
  activate:(id:string)=>boolean;create:()=>void;close:(id:string)=>void}){
  const strip=document.createElement('div');strip.id='desk-tabs';
  const list=document.createElement('div');list.id='desk-tab-list';list.setAttribute('role','tablist');
  const add=document.createElement('button');add.id='desk-tab-new';add.type='button';add.append(createIcon('plus',18));
  add.dataset.deskSwitch='';add.onclick=hooks.create;
  const previous=document.createElement('button'),next=document.createElement('button');
  previous.id='desk-tabs-previous';next.id='desk-tabs-next';previous.type=next.type='button';
  previous.append(document.createTextNode('‹'));next.append(document.createTextNode('›'));
  const updateArrows=()=>{previous.disabled=list.scrollLeft<=1;next.disabled=list.scrollLeft>=list.scrollWidth-list.clientWidth-1;};
  let scrollTarget=0,scrolling=false;
  const step=(direction:number)=>{if(!scrolling)scrollTarget=list.scrollLeft;scrollTarget=Math.max(0,Math.min(list.scrollWidth-list.clientWidth,scrollTarget+direction*180));scrolling=true;list.scrollTo({left:scrollTarget,behavior:'smooth'});};
  previous.onclick=()=>step(-1);next.onclick=()=>step(1);
  list.addEventListener('scroll',updateArrows);list.addEventListener('scrollend',()=>{scrolling=false;updateArrows();});
  // Wheel/drag scrolling starts from the user's position on the next arrow click.
  list.addEventListener('wheel',()=>{scrolling=false;},{passive:true});
  list.addEventListener('pointerdown',()=>{scrolling=false;});
  new ResizeObserver(updateArrows).observe(list);
  let activeId='';
  strip.append(previous,list,next,add);app.querySelector('footer')!.before(strip);
  function refresh(){
    strip.setAttribute('aria-label',t('files:deskTabs'));list.setAttribute('aria-label',t('files:deskTabs'));
    previous.title=t('desktop:previousTab');next.title=t('desktop:nextTab');
    previous.setAttribute('aria-label',previous.title);next.setAttribute('aria-label',next.title);
    add.title=t('files:newDesk');add.setAttribute('aria-label',add.title);
    const sessions=hooks.sessions(),active=hooks.active();
    // Keep buttons stable while typing or changing the document revision.
    for(const node of [...list.children])if(!sessions.some(s=>s.desk.sessionId===(node as HTMLElement).dataset.sessionId))node.remove();
    for(const session of sessions){
      const id=session.desk.sessionId;
      let wrapper=[...list.children].find(node=>(node as HTMLElement).dataset.sessionId===id) as HTMLElement|undefined;
      if(!wrapper){
        wrapper=document.createElement('div');wrapper.className='desk-tab';wrapper.dataset.sessionId=id;
        const select=document.createElement('button');select.type='button';select.className='desk-tab-select';select.dataset.deskSwitch='';
        select.id=`desk-tab-${id}`;select.setAttribute('role','tab');select.setAttribute('aria-controls','workspace');
        select.onclick=()=>hooks.activate(id);
        select.onkeydown=event=>{const sessions=hooks.sessions(),index=sessions.indexOf(session);let next:number|undefined;
          if(event.key==='ArrowRight')next=(index+1)%sessions.length;
          if(event.key==='ArrowLeft')next=(index+sessions.length-1)%sessions.length;
          if(event.key==='Home')next=0;if(event.key==='End')next=sessions.length-1;
          if(next!==undefined){event.preventDefault();const target=hooks.sessions()[next];if(target){if(hooks.activate(target.desk.sessionId))document.getElementById(`desk-tab-${target.desk.sessionId}`)?.focus();}}
        };
        const close=document.createElement('button');close.type='button';close.className='desk-tab-close';close.dataset.deskSwitch='';close.append(createIcon('x',14));
        close.onclick=()=>hooks.close(id);wrapper.append(select,close);list.append(wrapper);
      }
      const name=session.desk.settingsSnapshot().name||t('controls:untitled'),selected=session===active;
      const select=wrapper.querySelector<HTMLButtonElement>('.desk-tab-select')!,close=wrapper.querySelector<HTMLButtonElement>('.desk-tab-close')!;
      select.textContent=(session.desk.hasUnsavedChanges()?'● ':'')+name;select.title=`${name} [${session.desk.deskId}]`;
      select.setAttribute('aria-selected',String(selected));select.tabIndex=selected?0:-1;wrapper.classList.toggle('active',selected);
      close.title=t('files:closeDesk',{name});close.setAttribute('aria-label',close.title);
    }
    if(activeId!==active.desk.sessionId){
      activeId=active.desk.sessionId;
      const tab=[...list.children].find(node=>(node as HTMLElement).dataset.sessionId===activeId) as HTMLElement|undefined;
      if(tab){const left=tab.offsetLeft-list.offsetLeft,right=left+tab.offsetWidth;
        if(left<list.scrollLeft)list.scrollLeft=left;
        else if(right>list.scrollLeft+list.clientWidth)list.scrollLeft=right-list.clientWidth;
      }
      scrolling=false;
    }
    updateArrows();
  }
  strip.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight','Home','End','Enter',' '].includes(event.key))event.stopPropagation();});
  document.addEventListener(languageChangeEvent,refresh);refresh();return{refresh};
}
