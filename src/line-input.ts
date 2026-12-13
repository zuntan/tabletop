import { uiErrorMessage } from './i18n/errors';
import { uiText, uiAttribute } from './i18n/dom';
import { t } from './i18n';
import type {Desk,DeskObject} from './model';
import {createIcon} from './icons';
import {anchorPoint,endpoints,type Point} from './geometry';
import {element as svg} from './diagram-drawing';
import {snapLinePoint,simplifyStroke,continuousLineOperations,type LinePoint} from './continuous-lines';
import {lineAngleStep,acceptsLineAngle} from './line-angle';

type Mode='continuous'|'free';
export function createLineInput(canvas:SVGSVGElement,viewport:SVGGElement,button:HTMLButtonElement,desk:Desk,
 world:(event:PointerEvent)=>Point,zoom:()=>number,appearance:()=>Partial<DeskObject>,refresh:()=>void,canStart:()=>boolean,report:(text:string,error?:boolean)=>void,snapScene:()=>DeskObject[]=()=>desk.snapshot()){
 const wrap=document.createElement('span');wrap.className='line-input-tools';button.before(wrap);wrap.append(button);
 const trigger=document.createElement('button');trigger.type='button';trigger.id='line-input-open';trigger.append(createIcon('chevron-down',12));uiAttribute(trigger,'title','actions:lineInput');uiAttribute(trigger,'aria-label','actions:lineInput');trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded','false');wrap.append(trigger);
 const menu=document.createElement('div');menu.id='line-input-menu';menu.popover='auto';menu.setAttribute('role','menu');uiAttribute(menu,'aria-label','actions:lineInput');document.body.append(menu);trigger.popoverTargetElement=menu;
 const layer=svg('g',{'pointer-events':'none','aria-hidden':'true','data-line-input-preview':''});viewport.append(layer);
 let mode:Mode|null=null,tail:LinePoint|undefined,origin:LinePoint|undefined,created:string[]=[],revision=0,generation='',pointer:number|undefined,stroke:Point[]=[],strokeZoom=1,space=false;
 let cachedRevision=-1,cachedGeneration='',cachedCreated:string[]|undefined,cachedExisting:string[]=[];
 const existing=()=>{
  if(cachedRevision!==desk.revision||cachedGeneration!==desk.documentGeneration||cachedCreated!==created){
   const ids=new Set(created.length?desk.snapshot().map(o=>o.id):[]);
   cachedExisting=created.filter(id=>ids.has(id));cachedRevision=desk.revision;cachedGeneration=desk.documentGeneration;cachedCreated=created;
  }
  return cachedExisting;
 };
 let hover:Point|undefined;
 function finish(message=true){const ids=existing();mode=null;tail=origin=undefined;stroke=[];const captured=pointer;pointer=undefined;if(captured!==undefined&&canvas.hasPointerCapture(captured))canvas.releasePointerCapture(captured);layer.replaceChildren();delete canvas.dataset.lineInput;trigger.removeAttribute('data-active');document.querySelector('#selection-mode')?.setAttribute('aria-pressed','true');if(ids.length)desk.select(ids);created=[];refresh();if(message)report(ids.length?t('actions:linesCreated',{count:ids.length}):t('actions:linesFinished'));}
 const valid=()=>{if(desk.documentGeneration===generation&&desk.revision===revision)return true;finish(false);report(t('actions:linesChanged'),true);return false;};
 function start(value:Mode){if(!canStart())return;finish(false);mode=value;revision=desk.revision;generation=desk.documentGeneration;canvas.dataset.lineInput=value;trigger.dataset.active='true';document.querySelector('#selection-mode')?.setAttribute('aria-pressed','false');canvas.focus({preventScroll:true});report(value==='continuous'?t('actions:continuousHint'):t('actions:freeHint'));}
 for(const [value,label]of [['continuous','actions:continuous'],['free','actions:free']] as const){const item=document.createElement('button');item.type='button';item.append(createIcon(value==='continuous'?'stroke-dynamic':'pencil'),uiText(document.createElement('span'),label));item.setAttribute('role','menuitem');item.onclick=()=>{menu.hidePopover();start(value);};menu.append(item);}
 menu.addEventListener('toggle',()=>{const open=menu.matches(':popover-open');trigger.setAttribute('aria-expanded',String(open));if(open){const rect=trigger.getBoundingClientRect();menu.style.left=`${Math.max(8,Math.min(button.getBoundingClientRect().left,innerWidth-menu.offsetWidth-8))}px`;menu.style.top=`${rect.bottom+6}px`;}});
 menu.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){menu.hidePopover();trigger.focus();}if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();const items=[...menu.querySelectorAll('button')],index=items.indexOf(document.activeElement as HTMLButtonElement);items[(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}});
 trigger.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();event.stopPropagation();menu.showPopover();menu.querySelector('button')?.focus();}});
 function preview(points:Point[]){layer.replaceChildren();if(!points.length)return;const style=appearance(),stroke=style.stroke??'#334155';if(points.length>1)layer.append(svg('polyline',{points:points.map(p=>`${p.x},${p.y}`).join(' '),fill:'none',stroke,'stroke-width':style.strokeWidth??2,'stroke-linecap':'round','stroke-linejoin':'round',opacity:.65}));for(const p of [points[0],points.at(-1)!])layer.append(svg('circle',{cx:p.x,cy:p.y,r:4/zoom(),fill:'#fff',stroke,'stroke-width':1.5/zoom()}));}
 function commit(points:Point[],start:LinePoint,end:LinePoint){const result=continuousLineOperations(desk.snapshot(),points,appearance(),start,end);if(!result.ids.length)return false;desk.execute({actor:'human',snap:'exact',expectedRevision:revision,operations:result.operations});revision=desk.revision;created.push(...result.ids);refresh();return true;}
 function pointAt(raw:Point,keys:{ctrlKey:boolean;shiftKey:boolean;altKey:boolean}){
  const scene=snapScene();
  const livePoint=(p:LinePoint|undefined)=>{
   if(!p)return p;
   if(p.endpoint){const o=scene.find(o=>o.id===p.endpoint!.id);if(o?.type==='line')return{...p,point:endpoints(o)[p.endpoint.side]};}
   if(p.binding){const o=scene.find(o=>o.id===p.binding!.objectId);if(o)return{...p,point:anchorPoint(o,p.binding.anchor)};}
   return p;
  };
  if(mode==='continuous'){tail=livePoint(tail);origin=livePoint(origin);}
  const end=snapLinePoint(raw,scene,zoom(),desk.settingsSnapshot().grid,keys.altKey,
   mode==='continuous'&&tail?{origin:tail.point,step:lineAngleStep(keys)}:undefined);
  return mode==='continuous'&&closed(end,raw,keys)?{point:origin!.point,endpoint:{id:existing()[0],side:'start' as const}}:end;
 }
 function point(event:PointerEvent){return pointAt(world(event),event);}
 function closed(p:LinePoint,raw:Point,keys:{ctrlKey:boolean;shiftKey:boolean;altKey:boolean}){return !keys.altKey&&origin&&existing().length>=2
  &&(!tail||acceptsLineAngle(tail.point,raw,origin.point,lineAngleStep(keys)))
  &&Math.hypot(p.point.x-origin.point.x,p.point.y-origin.point.y)<=12/zoom();}
 function updateAngleKeys(event:KeyboardEvent){
  if(mode==='continuous'&&tail&&hover&&['Control','Shift','Alt'].includes(event.key)&&valid())previewNext(hover,event);
 }
 function previewNext(raw:Point,keys:{ctrlKey:boolean;shiftKey:boolean;altKey:boolean}){const end=pointAt(raw,keys);if(tail)preview([tail.point,end.point]);}
 const stop=(event:Event)=>{event.preventDefault();event.stopImmediatePropagation();};
 canvas.addEventListener('pointerdown',event=>{
  if(mode&&pointer!==undefined){stop(event);return;}
  if(!mode||space||event.button!==0)return;if(!valid())return;stop(event);
  try{
   hover=world(event);
   if(mode==='continuous'){
    let end=point(event);
    if(!tail){tail=origin=end;preview([end.point]);report(t('actions:nextVertex'));return;}
    const closes=closed(end,world(event),event);
    if(Math.hypot(end.point.x-tail.point.x,end.point.y-tail.point.y)<1e-6)return;
    if(commit([tail.point,end.point],tail,end)){const id=existing().at(-1)!;tail={point:end.point,endpoint:{id,side:'end'}};preview([end.point]);if(closes)finish();}
   }else{pointer=event.pointerId;strokeZoom=zoom();tail=origin=point(event);stroke=[tail.point];canvas.setPointerCapture(pointer);preview(stroke);}
  }catch(error){finish(false);report(uiErrorMessage(error),true);}
 },true);
 canvas.addEventListener('pointermove',event=>{
  if(!mode||space)return;if(!valid())return;
  if(mode==='continuous'){hover=world(event);if(tail)previewNext(hover,event);return;}
  if(pointer!==event.pointerId)return;stop(event);
  const p=world(event),last=stroke.at(-1)!;if(Math.hypot(p.x-last.x,p.y-last.y)*strokeZoom<2)return;
  stroke.push(p);if(stroke.length>4096)stroke=stroke.filter((_,i)=>i%2===0||i===stroke.length-1);preview(stroke);
 },true);
 canvas.addEventListener('pointerup',event=>{
  if(!mode||mode!=='free'||pointer!==event.pointerId)return;stop(event);if(!valid())return;
  try{
   let end=point(event);const raw=world(event);stroke.push(raw);
   if(!event.altKey&&origin&&stroke.length>3&&Math.hypot(raw.x-origin.point.x,raw.y-origin.point.y)*strokeZoom<=12)end=origin;
   const points=simplifyStroke(stroke,strokeZoom);if(points.length>1){points[0]=tail!.point;points[points.length-1]=end.point;commit(points,tail!,end);}finish();
  }catch(error){finish(false);report(uiErrorMessage(error),true);}
 },true);
 canvas.addEventListener('pointercancel',event=>{if(mode&&pointer===event.pointerId){stop(event);finish();}},true);
 canvas.addEventListener('lostpointercapture',event=>{if(mode&&pointer===event.pointerId)finish();},true);
 canvas.addEventListener('dblclick',event=>{if(mode)stop(event);},true);
 canvas.addEventListener('wheel',event=>{if(pointer!==undefined)stop(event);},{capture:true,passive:false});
 document.addEventListener('pointerdown',event=>{if(mode&&!canvas.contains(event.target as Node))finish();},true);
 window.addEventListener('keydown',event=>{
  if(!mode)return;if(event.code==='Space'){space=true;return;}
  if((event.target as Element)?.closest('input,textarea,select'))return;
  updateAngleKeys(event);
  if(event.key==='Enter'||event.key==='Escape'){stop(event);finish();return;}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){
   stop(event);if(pointer!==undefined){finish();return;}
   try{if(event.shiftKey)desk.redo();else if(existing().length)desk.undo();else {tail=origin=undefined;layer.replaceChildren();return;}revision=desk.revision;
    const ids=existing();tail=ids.length?{point:endpoints(desk.get(ids.at(-1)!)).end,endpoint:{id:ids.at(-1)!,side:'end'}}:origin;
    refresh();if(tail)preview([tail.point]);else layer.replaceChildren();
   }catch(error){report(uiErrorMessage(error),true);}return;
  }
  if(event.key==='Delete'||event.key==='Backspace'){stop(event);return;}
 },true);
 window.addEventListener('keyup',event=>{if(event.code==='Space')space=false;updateAngleKeys(event);});
 window.addEventListener('blur',()=>{space=false;if(mode)finish();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode)finish();});
 return{start,bindDesk(next:Desk){desk=next;},isActive:()=>mode!==null,isDrawing:()=>pointer!==undefined,finish:()=>{if(mode)finish();}};
}
