import type {DeskObject} from './model';
import {anchorPoint,endpoints,isConnector} from './geometry';
import {pinScreenObject} from './pin-series';

type Member={object:DeskObject;side:'start'|'end'};
const cache=new WeakMap<DeskObject[],{byId:Map<string,DeskObject>;leaders:Map<string,Member>}>();
function index(scene:DeskObject[]){
  const known=cache.get(scene);if(known)return known;
  const byId=new Map(scene.map(o=>[o.id,o])),groups=new Map<string,Member[]>();
  const filed=new Set(scene.filter(o=>o.type==='file').flatMap(o=>o.fileMembers??[]));
  for(const object of scene)if(object.type==='line')for(const side of ['start','end'] as const){
    const id=object[side==='start'?'startJunction':'endJunction'];if(!id)continue;
    const members=groups.get(id)??[];members.push({object,side});groups.set(id,members);
  }
  const leaders=new Map([...groups].map(([id,members])=>[id,members.find(m=>filed.has(m.object.id))
    ??members.find(m=>m.object[m.side==='start'?'startBinding':'endBinding'])??members[0]]));
  const result={byId,leaders};cache.set(scene,result);return result;
}

/** Pin glyphs keep their screen size. Lines and endpoint gestures must use the
 * same visible pin anchors while retaining model coordinates for persistence. */
export function connectorViewEndpoints(object:DeskObject,scene:DeskObject[],zoom:number){
  const {byId,leaders}=index(scene);
  const points=endpoints(object);
  for(const side of ['start','end'] as const){
    const junction=object[side==='start'?'startJunction':'endJunction'];
    const leader=junction?leaders.get(junction):undefined;
    const source=leader?.object??object,sourceSide=leader?.side??side;
    const binding=source[sourceSide==='start'?'startBinding':'endBinding'];
    if(leader)points[side]=endpoints(source)[sourceSide];
    const target=binding&&byId.get(binding.objectId);
    if(target?.type==='label')points[side]=anchorPoint(pinScreenObject(target,zoom),binding!.anchor);
  }
  return points;
}

/** Resolve the geometry actually drawn at this zoom, including pin-bound callouts. */
export function connectedObjectForView(object:DeskObject,scene:DeskObject[],zoom:number):DeskObject{
 if(isConnector(object)){
  const points=connectorViewEndpoints(object,scene,zoom);
  return{...object,x:points.start.x,y:points.start.y,x2:points.end.x,y2:points.end.y};
 }
 const binding=object.callout?.binding,target=binding&&index(scene).byId.get(binding.objectId);
 return target?.type==='label'?{...object,callout:{...object.callout!,...anchorPoint(pinScreenObject(target,zoom),binding!.anchor)}}:object;
}
