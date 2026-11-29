import type {Point} from './geometry';

export type LineAngleStep = 0 | 15 | 90;
export type LineAngleConstraint = {origin:Point;step:LineAngleStep};
export const lineAngleStep=(keys:{ctrlKey:boolean;shiftKey:boolean}):LineAngleStep=>keys.ctrlKey?(keys.shiftKey?15:90):0;

function direction(origin:Point,point:Point,step:LineAngleStep):Point {
  const angle=Math.round(Math.atan2(point.y-origin.y,point.x-origin.x)/(step*Math.PI/180))*step*Math.PI/180;
  const x=Math.cos(angle),y=Math.sin(angle);
  return {x:Math.abs(x)<1e-12?0:x,y:Math.abs(y)<1e-12?0:y};
}
/** Project the pointer onto the nearest permitted ray; length stays freely draggable. */
export function constrainLineAngle(origin:Point,point:Point,step:LineAngleStep):Point {
  if(!step)return point;
  const unit=direction(origin,point,step),length=(point.x-origin.x)*unit.x+(point.y-origin.y)*unit.y;
  return {x:origin.x+unit.x*length,y:origin.y+unit.y*length};
}
/** A connection must lie on the same ray as the angle-constrained pointer. */
export function acceptsLineAngle(origin:Point,point:Point,candidate:Point,step:LineAngleStep):boolean {
  if(!step)return true;
  const dx=candidate.x-origin.x,dy=candidate.y-origin.y;
  if(Math.hypot(point.x-origin.x,point.y-origin.y)<1e-9)return Math.hypot(dx,dy)<1e-6;
  const unit=direction(origin,point,step);
  return Math.abs(dx*unit.y-dy*unit.x)<1e-6&&dx*unit.x+dy*unit.y>=-1e-6;
}
