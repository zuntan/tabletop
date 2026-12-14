import {overviewLayout} from './desk-overview-values';
import type {OverviewSnapshot} from './desk-overview-map';
export type OverviewCenter={x:number;y:number};
/** Capture the projection at pointer-down, so redraws cannot amplify drag deltas. */
export function installOverviewPan(map:SVGSVGElement,options:{state:()=>{snapshot:OverviewSnapshot;context:string}|null;canStart:()=>boolean;move:(center:OverviewCenter,context:string)=>void}){
 let drag:{pointer:number;x:number;y:number;center:OverviewCenter;scale:number;context:string}|undefined;
 function point(event:PointerEvent){const matrix=map.getScreenCTM();return matrix?new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()):null;}
 const finish=(event?:PointerEvent)=>{if(!drag||event&&event.pointerId!==drag.pointer)return;const id=drag.pointer;drag=undefined;map.classList.remove('overview-panning');if(map.hasPointerCapture(id))map.releasePointerCapture(id);};
 map.addEventListener('pointerdown',event=>{if(event.button!==0||drag||!options.canStart())return;const state=options.state(),p=point(event);if(!state||!p)return;const{view}=state.snapshot,layout=overviewLayout(state.snapshot.all,view);drag={pointer:event.pointerId,x:p.x,y:p.y,center:{x:view.x+view.width/2,y:view.y+view.height/2},scale:layout.scale,context:state.context};map.setPointerCapture(event.pointerId);map.classList.add('overview-panning');event.preventDefault();event.stopPropagation();});
 map.addEventListener('pointermove',event=>{if(!drag||event.pointerId!==drag.pointer)return;const state=options.state(),p=point(event);if(!p||state?.context!==drag.context){finish(event);return;}const center={x:drag.center.x+(p.x-drag.x)/drag.scale,y:drag.center.y+(p.y-drag.y)/drag.scale};if(Number.isFinite(center.x)&&Number.isFinite(center.y))options.move(center,drag.context);event.preventDefault();event.stopPropagation();});
 for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)map.addEventListener(name,finish);
 window.addEventListener('blur',()=>finish());
 return {cancel:()=>finish(),active:()=>!!drag};
}
