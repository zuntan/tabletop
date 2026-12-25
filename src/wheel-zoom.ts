import type {Camera} from './camera-control';
import {clampDeskZoom} from './camera-zoom';

type Point={x:number;y:number};
type Clock={now:()=>number;request:(callback:(time:number)=>void)=>number;cancel:(id:number)=>void};
export function wheelPixels(delta:number,mode:number,pageHeight:number){return delta*(mode===1?16:mode===2?pageHeight:1);}
/** At 120 pixel units, normal input multiplies by 1.12 and fine input by 1.06. */
export function wheelZoomFactor(delta:number,mode:number,pageHeight:number,fine=false){
 const pixels=wheelPixels(delta,mode,pageHeight);
 return Math.exp(Math.max(-20,Math.min(20,-pixels/120*Math.log(fine?1.06:1.12))));
}

/** Screen-pixel vertical scrolling: accumulation never changes zoom or document state. */
export class WheelPan {
 private frame:number|undefined;
 private target:number|undefined;
 private previous=0;
 private inputTime=0;
 constructor(private read:()=>Camera,private apply:(camera:Camera)=>void,private clock:Clock={now:()=>performance.now(),request:cb=>requestAnimationFrame(cb),cancel:id=>cancelAnimationFrame(id)}){}
 stop(){if(this.frame!==undefined)this.clock.cancel(this.frame);this.frame=undefined;this.target=undefined;}
 scroll(pixels:number,instant=false){
  if(!Number.isFinite(pixels)||pixels===0)return;
  const current=this.read();this.target=(this.target??current.y)-pixels;this.inputTime=this.clock.now();
  if(instant){const y=this.target;this.stop();this.apply({...current,y});return;}
  if(this.frame===undefined){this.previous=this.inputTime;this.frame=this.clock.request(time=>this.tick(time));}
 }
 private tick(time:number){
  this.frame=undefined;if(this.target===undefined)return;
  const current=this.read(),target=this.target,gap=target-current.y,elapsed=Math.max(0,time-this.previous);this.previous=time;
  const done=Math.abs(gap)<.01||time-this.inputTime>=220;
  if(done)this.target=undefined;
  try{this.apply({...current,y:done?target:current.y+gap*(1-Math.exp(-elapsed/45))});}catch(error){this.stop();throw error;}
  if(!done)this.frame=this.clock.request(timestamp=>this.tick(timestamp));
 }
}

/** Retarget one short zoom chase; inputs accumulate against the target, not the lagging view. */
export class WheelZoom {
 /** Optional rendering hint, only while the camera is between zoom levels. */
 onMotionChange?: (active:boolean)=>void;
 private moving=false;
 private motion(active:boolean){
  if(this.moving===active)return;
  this.moving=active;
  this.onMotionChange?.(active);
 }
 private frame:number|undefined;
 private target:number|undefined;
 private anchor:Point={x:0,y:0};
 private world:Point={x:0,y:0};
 private previous=0;
 private inputTime=0;
 constructor(private read:()=>Camera,private apply:(camera:Camera)=>void,private clock:Clock={now:()=>performance.now(),request:cb=>requestAnimationFrame(cb),cancel:id=>cancelAnimationFrame(id)}){}
 stop(){if(this.frame!==undefined)this.clock.cancel(this.frame);this.frame=undefined;this.target=undefined;this.motion(false);}
 zoom(factor:number,anchor:Point,instant=false){
  const current=this.read();
  this.target=clampDeskZoom((this.target??current.zoom)*factor);
  this.anchor={...anchor};this.world={x:(anchor.x-current.x)/current.zoom,y:(anchor.y-current.y)/current.zoom};
  this.inputTime=this.clock.now();
  if(instant){const target=this.target;this.stop();this.present(target);return;}
  if(this.frame===undefined){this.previous=this.inputTime;this.frame=this.clock.request(time=>this.tick(time));}
 }
 private present(zoom:number){this.apply({zoom,x:this.anchor.x-this.world.x*zoom,y:this.anchor.y-this.world.y*zoom});}
 private tick(time:number){
  this.frame=undefined;if(this.target===undefined)return;
  const target=this.target,current=this.read().zoom;
  const gap=Math.log(target/current),elapsed=Math.max(0,time-this.previous);this.previous=time;
  if(Math.abs(gap)<.0001||time-this.inputTime>=220){this.stop();this.present(target);return;}
  const next=clampDeskZoom(current*Math.exp(gap*(1-Math.exp(-elapsed/45))));
  try{this.motion(true);this.present(next);}catch(error){this.stop();throw error;}
  this.frame=this.clock.request(timestamp=>this.tick(timestamp));
 }
}
