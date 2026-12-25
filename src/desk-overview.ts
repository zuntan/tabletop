import {uiStorage} from './ui-storage';
import { t, languageChangeEvent } from './i18n';
import { uiText, uiAttribute } from './i18n/dom';
import {cameraView,type Camera} from './camera-control';
import {bounds,isConnector} from './geometry';
import type {DeskObject} from './model';
import {overviewUnion,offscreenDirections,type OverviewRect} from './desk-overview-values';
import './desk-overview.css';
import {installOverviewPan,type OverviewCenter} from './overview-pan';
import {createOverviewMap,type OverviewSnapshot} from './desk-overview-map';

/** Cached object rectangles, two SVG rectangles, and a constant-time low-zoom direction check. */
export function createDeskOverview(workspace:HTMLElement,canvas:SVGSVGElement,message:HTMLElement,camera:Camera,pan?:{context:()=>string;canStart:()=>boolean;move:(center:OverviewCenter,context:string)=>void}){
  const status=document.createElement('span');status.id='offscreen-indicator';status.hidden=true;
  const statusText=document.createElement('span');statusText.id='desk-status-text';message.before(statusText);statusText.append(message,status);
  const control=document.createElement('div');control.id='desk-overview';
  const toggle=document.createElement('button');toggle.type='button';toggle.id='overview-toggle';uiAttribute(toggle,'title','controls:showMap');uiAttribute(toggle,'aria-label','controls:showMap');
  const ns='http://www.w3.org/2000/svg';
  const icon=document.createElementNS(ns,'svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('width','16');icon.setAttribute('height','16');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.5');icon.setAttribute('aria-hidden','true');
  for(const [x,y,w,h] of [[3,4,18,16],[7,8,9,7]]){const rect=document.createElementNS(ns,'rect');for(const [key,value] of Object.entries({x,y,width:w,height:h,rx:1}))rect.setAttribute(key,String(value));icon.append(rect);}toggle.append(icon);
  const drawing=createOverviewMap(),panel=drawing.panel;toggle.setAttribute('aria-controls',panel.id);control.append(toggle,panel);workspace.append(control);
  const listeners=new Set<(snapshot:OverviewSnapshot)=>void>();
  let open=false;try{open=uiStorage().getItem('tabletop.overview.open')==='true';}catch{/* In-memory fallback. */}
  let all:OverviewRect|null=null,frame=0,floating=false;
  // A camera change can precede the scheduled paint. Pair the latest view
  // with the current zoom and desk when a drag starts or a mirror opens.
  function snapshot():OverviewSnapshot|null{
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(width<=0||height<=0)return null;
    return {all,view:cameraView(camera,{width,height}).visibleBounds};
  }
  function update(){
    frame=0;
    const current=snapshot();if(!current)return;
    const {view}=current;
    const directions=camera.zoom<.1?offscreenDirections(all,view):'';
    const label=directions?t('tools:offscreen',{directions}):'';
    if(status.textContent!==label)status.textContent=label;status.hidden=!directions;
    status.title=t('tools:offscreenHint');
    panel.hidden=!open||floating;
    toggle.setAttribute('aria-expanded',String(open));
    if(!panel.hidden)drawing.render(current);
    for(const callback of listeners)callback(current);
  }
  if(pan)installOverviewPan(drawing.map,{
    state:()=>{const current=snapshot();return current?{snapshot:current,context:pan.context()}:null;},
    canStart:pan.canStart,move:pan.move,
  });
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  document.addEventListener(languageChangeEvent,schedule);
  toggle.onclick=()=>{open=!open;try{uiStorage().setItem('tabletop.overview.open',String(open));}catch{/* In-memory fallback. */}schedule();};
  control.onkeydown=event=>{if(event.key===' '||event.key==='Enter')event.stopPropagation();};
  control.addEventListener('pointerdown',event=>event.stopPropagation());control.addEventListener('wheel',event=>event.stopPropagation());
  new ResizeObserver(schedule).observe(canvas);
  function setDisplay(visible:boolean,corner:'top-left'|'bottom-right',detached=false){
    open=visible;floating=detached;control.dataset.corner=corner;
    if(floating)toggle.removeAttribute('aria-controls');else toggle.setAttribute('aria-controls',panel.id);
    schedule();
  }
  return {control,toggle,panel,setDisplay,snapshot,
    subscribe(callback:(snapshot:OverviewSnapshot)=>void){listeners.add(callback);return()=>listeners.delete(callback);},
    bindCamera(next:Camera){camera=next;all=null;},cameraChanged:schedule,
    setObjects(objects:readonly DeskObject[]){
      const boxes=objects.map(object=>isConnector(object)?bounds(object):{x:object.x,y:object.y,width:object.width,height:object.height});
      all=overviewUnion(boxes);schedule();
    },
  };
}
