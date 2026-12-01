import type {Camera} from './camera-control';
import {clampDeskZoom} from './camera-zoom';

type Point={x:number;y:number};
type Clock={now:()=>number;request:(callback:(time:number)=>void)=>number;cancel:(id:number)=>void};
/** At 120 pixel units, normal input multiplies by 1.12 and Ctrl fine input by 1.06. */
export function wheelZoomFactor(delta:number,mode:number,pageHeight:number,fine=false){
 const pixels=delta*(mode===1?16:mode===2?pageHeight:1);
 return Math.exp(Math.max(-20,Math.min(20,-pixels/120*Math.log(fine?1.06:1.12))));
}

/** Retarget one short zoom chase; inputs accumulate against the target, not the lagging view. */
export class WheelZoom {
 private frame:number|undefined;
 private target:number|undefined;
 private anchor:Point={x:0,y:0};
 private world:Point={x:0,y:0};
 private previous=0;
 private inputTime=0;
 constructor(private read:()=>Camera,private apply:(camera:Camera)=>void,private clock:Clock={now:()=>performance.now(),request:cb=>requestAnimationFrame(cb),cancel:id=>cancelAnimationFrame(id)}){}
 stop(){if(this.frame!==undefined)this.clock.cancel(this.frame);this.frame=undefined;this.target=undefined;}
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
  if(Math.abs(gap)<.0001||time-this.inputTime>=220){this.target=undefined;this.present(target);return;}
  const next=clampDeskZoom(current*Math.exp(gap*(1-Math.exp(-elapsed/45))));
  try{this.present(next);}catch(error){this.stop();throw error;}
  this.frame=this.clock.request(timestamp=>this.tick(timestamp));
 }
}
