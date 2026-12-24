import {installContextMenu} from './desktop-context-menu';
import {initializePreferences,watchStyle} from "./desktop-preferences";
await initializePreferences();watchStyle();
import {installOverviewPan,type OverviewCenter} from './overview-pan';
import {native} from './desktop-host';
import {createIcon} from './icons';
import {t,isUiLanguage,setUiLanguage} from './i18n';
import {translateUi} from './i18n/dom';
import {createOverviewMap,type OverviewSnapshot} from './desk-overview-map';
import {createOverviewPlacementMenu,type OverviewPlacement} from './overview-placement-menu';
import {randomUuid} from './portable-crypto';
import './style.css';import './ui-theme.css';import './desk-overview.css';import './panel-placement-menu.css';
const api=native(),params=new URLSearchParams(location.search),instance=params.get('instance');if(!instance)throw Error('Missing map instance');
const language=params.get('language');if(isUiLanguage(language))await setUiLanguage(language);
document.documentElement.dataset.appMode='desktop';document.documentElement.dataset.panelWindow='overview';document.title=t('desktop:overview');
const host=document.querySelector<HTMLElement>('#app')!,bar=document.createElement('div');bar.id='overview-heading';const title=document.createElement('span');title.textContent=document.title;
const button=document.createElement('button');button.type='button';button.id='overview-placement';button.append(createIcon('chevron-down',12));button.title=t('desktop:dock');button.setAttribute('aria-label',button.title);button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');const menu=document.createElement('div');menu.id='overview-placement-menu';menu.popover='auto';button.popoverTargetElement=menu;
const drawing=createOverviewMap(),status=document.createElement('p');status.id='overview-status';status.setAttribute('role','status');status.hidden=true;bar.append(title,button);host.append(bar,drawing.panel,status,menu);
let mapState:{snapshot:OverviewSnapshot;context:string}|null=null;let queuedPan:{center:OverviewCenter;context:string}|undefined,panRequest:string|undefined,panTimer:ReturnType<typeof setTimeout>|undefined;
let serial=0,corner:'top-left'|'bottom-right'='top-left',pending:string|undefined,timer:ReturnType<typeof setTimeout>|undefined,rendering=Promise.resolve();
function report(error:unknown){status.textContent=error instanceof Error?error.message:String(error);status.hidden=false;}
function pumpPan(){if(panRequest||!queuedPan)return;const value=queuedPan;queuedPan=undefined;const id=randomUuid();panRequest=id;panTimer=setTimeout(()=>{panRequest=undefined;queuedPan=undefined;drag.cancel();report('Map drag timed out');},10000);void api.core.invoke('desktop_panel_request',{request:{panel:'overview',instance,id,deadline:Date.now()+10000,action:{kind:'overviewPan',...value}}}).catch(error=>{clearTimeout(panTimer);panRequest=undefined;queuedPan=undefined;drag.cancel();report(error);});}
const drag=installOverviewPan(drawing.map,{state:()=>mapState,canStart:()=>!pending&&!panRequest,move:(center,context)=>{queuedPan={center,context};pumpPan();}});
function request(placement:OverviewPlacement){if(pending)return;pending=randomUuid();button.disabled=true;status.hidden=true;timer=setTimeout(()=>{pending=undefined;button.disabled=false;report('Map operation timed out');},10000);void api.core.invoke('desktop_panel_request',{request:{panel:'overview',instance,id:pending,deadline:Date.now()+10000,action:{kind:'overviewPlacement',placement}}}).catch(error=>{clearTimeout(timer);pending=undefined;button.disabled=false;report(error);});}
const choices=createOverviewPlacementMenu(menu,request);menu.addEventListener('beforetoggle',e=>{if((e as ToggleEvent).newState==='open'){choices.update('float');choices.position(button);}});menu.addEventListener('toggle',()=>button.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
await api.event.listen<{instance:string;serial:number;snapshot:OverviewSnapshot;context:string;corner:typeof corner;language:string;theme:string}>('desktop-panel-state',e=>{rendering=rendering.then(async()=>{const p=e.payload;if(p.instance!==instance||p.serial<=serial)return;serial=p.serial;corner=p.corner;if(mapState&&mapState.context!==p.context){drag.cancel();queuedPan=undefined;}mapState={snapshot:p.snapshot,context:p.context};if(isUiLanguage(p.language))await setUiLanguage(p.language);document.documentElement.dataset.theme=p.theme;translateUi(host);title.textContent=t('desktop:overview');document.title=title.textContent;button.title=t('desktop:dock');drawing.render(p.snapshot);document.body.dataset.panelReady='true';}).catch(report);});
await api.event.listen<{id:string;result:{ok:boolean;error?:string}}>('desktop-panel-reply',e=>{if(e.payload.id===panRequest){clearTimeout(panTimer);panRequest=undefined;if(e.payload.result.ok)pumpPan();else{queuedPan=undefined;drag.cancel();report(e.payload.result.error);}return;}if(e.payload.id!==pending)return;clearTimeout(timer);pending=undefined;button.disabled=false;if(!e.payload.result.ok)report(e.payload.result.error);});
await api.event.listen<{instance:string}>('desktop-panel-close-requested',e=>{if(e.payload.instance===instance)request(corner);});
await api.core.invoke('desktop_panel_hello',{panel:'overview',instance}).catch(report);

installContextMenu(report);
