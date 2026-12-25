import type {DesktopLayout} from './desktop-layout';
import {native} from './desktop-host';
import {randomUuid} from './portable-crypto';
import {createIcon} from './icons';
import {t,languageChangeEvent} from './i18n';
import {createOverviewPlacementMenu,type OverviewPlacement} from './overview-placement-menu';
import type {createDeskOverview} from './desk-overview';
import type {OverviewSnapshot} from './desk-overview-map';

/** Map mirror; bounds flow out and validated camera-only drag intents flow back. */
export function createDesktopOverview(overview:ReturnType<typeof createDeskOverview>,hooks:{context:()=>string;pan:(center:{x:number;y:number},context:string)=>void;canMove:()=>boolean;report:(error:unknown)=>void}){
 const api=native();let placement:OverviewPlacement=overview.toggle.getAttribute('aria-expanded')==='true'?'top-left':'hidden';
 let corner:'top-left'|'bottom-right'='top-left',last:OverviewPlacement='top-left',instance:string|undefined,ready=false,busy=false,serial=0,signature='';
 const menu=document.createElement('div');menu.id='overview-placement-menu';menu.popover='auto';
 const button=document.createElement('button');button.id='overview-placement';button.type='button';button.className='desktop-panel-options';button.append(createIcon('chevron-down',12));button.popoverTargetElement=menu;button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');
 const bar=document.createElement('div');bar.id='overview-heading';overview.toggle.before(bar);bar.append(overview.toggle,button);overview.control.append(menu);
 const choices=createOverviewPlacementMenu(menu,value=>{void change(value).catch(hooks.report);});
 menu.addEventListener('beforetoggle',event=>{if((event as ToggleEvent).newState==='open'){choices.update(placement);choices.position(button);}});
 menu.addEventListener('toggle',()=>button.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
 function display(){overview.setDisplay(placement!=='hidden',corner,placement==='float');button.title=t('desktop:dock');button.setAttribute('aria-label',t('desktop:dock'));}
 async function publish(force=false,view?:OverviewSnapshot){if(!instance||!ready)return;const snapshot=view??overview.snapshot();if(!snapshot)return;const data={snapshot,context:hooks.context(),corner,language:document.documentElement.lang,theme:document.documentElement.dataset.theme??'light'};const key=JSON.stringify(data);if(!force&&key===signature)return;const current=instance;try{await api.core.invoke('desktop_panel_publish',{panel:'overview',instance:current,payload:{...data,instance:current,serial:++serial}});if(instance===current)signature=key;}catch(error){if(instance===current)hooks.report(error);}}
 async function close(){if(!instance)return;const current=instance;await api.core.invoke('desktop_panel_close',{panel:'overview',instance:current,force:true});if(instance===current){instance=undefined;ready=false;signature='';}}
 async function change(value:OverviewPlacement){
  if(busy||!hooks.canMove())throw Error(t('files:desktopSwitchBusy'));
  busy=true;try{
   if(value==='float'&&!instance){const current=randomUuid();instance=current;ready=false;signature='';try{await api.core.invoke('desktop_panel_open',{panel:'overview',instance:current,language:document.documentElement.lang});}catch(error){if(instance===current)instance=undefined;throw error;}}
   else if(value!=='float')await close();
   placement=value;if(value==='top-left'||value==='bottom-right')corner=value;if(value!=='hidden')last=value;display();void publish(true);
  }finally{busy=false;}
 }
 overview.toggle.onclick=()=>{void change(placement==='hidden'?last:'hidden').catch(hooks.report);};
 overview.subscribe(view=>{void publish(false,view);});document.addEventListener(languageChangeEvent,()=>{display();void publish(true);});
 new MutationObserver(()=>{void publish(true);}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 const connected=(async()=>{
  await api.event.listen<{panel:string;instance:string}>('desktop-panel-ready',event=>{if(event.payload.panel==='overview'&&event.payload.instance===instance){ready=true;void publish(true);}});
  await api.event.listen<{panel:string;instance:string}>('desktop-panel-closed',event=>{if(event.payload.panel==='overview'&&event.payload.instance===instance){instance=undefined;ready=false;placement=corner;last=corner;display();}});
  await api.event.listen<{panel:string;instance:string;id:string;deadline:number;action:{kind:string;placement:OverviewPlacement;context:string;center:{x:number;y:number}}}>('desktop-panel-request',event=>{
   const request=event.payload;if(request.panel!=='overview'||request.instance!==instance)return;
   void(async()=>{try{if(request.deadline<Date.now()||!Number.isFinite(request.deadline))throw Error('Expired map request');if(request.action.kind==='overviewPan'){if(request.action.context!==hooks.context()||!request.action.center||!Number.isFinite(request.action.center.x)||!Number.isFinite(request.action.center.y))throw Error('The map changed');hooks.pan(request.action.center,request.action.context);}else if(request.action.kind==='overviewPlacement'&&['top-left','bottom-right','float','hidden'].includes(request.action.placement))await change(request.action.placement);else throw Error('Invalid map request');if(instance===request.instance)await api.core.invoke('desktop_panel_reply',{panel:'overview',instance,id:request.id,result:{ok:true}});}catch(error){hooks.report(error);if(instance===request.instance)await api.core.invoke('desktop_panel_reply',{panel:'overview',instance,id:request.id,result:{ok:false,error:error instanceof Error?error.message:String(error)}});}})().catch(hooks.report);
  });
 })();
 // Subscribe before the first native window can be opened.
 button.disabled=true;overview.toggle.disabled=true;void connected.then(()=>{button.disabled=false;overview.toggle.disabled=false;}).catch(hooks.report);display();
 return {
   snapshot:()=>({placement,corner,last}),
   async restore(saved:DesktopLayout['overview']){
     await connected;corner=saved.corner;last=saved.last;await change(saved.placement);
   },
   hide:()=>change("hidden"),hidden:()=>placement==='hidden',show:async()=>{await connected;await change(last);}};
}
