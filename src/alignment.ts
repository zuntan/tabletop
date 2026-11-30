import { objectSchema, type DeskObject, type Operation } from './model';
import { endpoints, resolveConnections } from './geometry';
import { clipFor, clipGroup } from './clip-bundles';
import { fileFor, fileGroup } from './clear-files';
import { rulerFor, rulerGroup } from './ruler-layout';
import { propSelectionBounds } from './prop-selection';
import { propertyEditable } from './property-selection';

export type AlignAction = 'left'|'center-x'|'right'|'top'|'center-y'|'bottom'|'center'
  |'centers-x'|'centers-y'|'gaps-x'|'gaps-y'|'width'|'height'|'size';
export type LayoutBox = {x:number;y:number;width:number;height:number};
export type LayoutUnit = {id:string;object:DeskObject;members:string[];box:LayoutBox};
export type AlignPlan = {operations:Operation[];skipped:number;processed:number;failed:boolean};
const containers = new Set(['clip','ruler','file']);
const epsilon = 1e-6;
export const isSizeAction = (action:AlignAction) => ['width','height','size'].includes(action);
export const isDistribution = (action:AlignAction) => /^(centers|gaps)-/.test(action);

/** Alignment uses card bodies, endpoints, and pin tips, never badges or callout tails. */
export function alignmentBox(o:DeskObject):LayoutBox {
  if(o.type==='line') { const p=endpoints(o);return {x:Math.min(p.start.x,p.end.x),y:Math.min(p.start.y,p.end.y),width:Math.abs(p.end.x-p.start.x),height:Math.abs(p.end.y-p.start.y)}; }
  if(o.type==='label')return {x:o.x+o.width/2,y:o.y+o.height,width:0,height:0};
  if(o.type==='prop')return propSelectionBounds(o);
  return {x:o.x,y:o.y,width:o.width,height:o.height};
}
function union(boxes:LayoutBox[]):LayoutBox {
  const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
  return {x,y,width:Math.max(...boxes.map(b=>b.x+b.width))-x,height:Math.max(...boxes.map(b=>b.y+b.height))-y};
}
function members(scene:DeskObject[],o:DeskObject) {
  return o.type==='file'?fileGroup(scene,o.id):o.type==='ruler'?rulerGroup(scene,o.id):o.type==='clip'?clipGroup(scene,o.id):[o];
}
export function alignmentUnits(scene:DeskObject[],ids:string[]):LayoutUnit[] {
  const selected=new Set(ids),objects=scene.filter(o=>selected.has(o.id));
  const owners=objects.filter(o=>containers.has(o.type));
  return objects.filter(o=>!owners.some(owner=>owner.id!==o.id&&members(scene,owner).some(p=>p.id===o.id)))
    .map(o=>{const group=members(scene,o);return{id:o.id,object:o,members:group.map(p=>p.id),box:union(group.map(alignmentBox))};});
}
function canMove(unit:LayoutUnit,axes:('x'|'y')[],scene:DeskObject[]):boolean {
  const o=unit.object;
  if(o.attachment || o.type==='line'&&(o.startBinding||o.endBinding||o.startJunction||o.endJunction))return false;
  // A paper alone must not translate its unselected clip/file implicitly.
  const file=fileFor(scene,o.id),clip=clipFor(scene,o.id);
  if(file&&file.id!==o.id || clip&&clip.id!==o.id)return false;
  return axes.every(key=>propertyEditable(o,key,scene,true));
}
function canSize(unit:LayoutUnit,axes:('width'|'height')[],scene:DeskObject[]) {
  const o=unit.object;
  if(containers.has(o.type)||o.type==='label')return false;
  if(o.type==='line')return !fileFor(scene,o.id)&&!o.startBinding&&!o.endBinding&&!o.startJunction&&!o.endJunction;
  if(o.attachment)return false;
  return axes.every(key=>propertyEditable(o,key,scene,true));
}
function translated(o:DeskObject,dx:number,dy:number):Partial<DeskObject> {
  if(Math.abs(dx)<epsilon)dx=0;if(Math.abs(dy)<epsilon)dy=0;
  if(o.type==='line'){const p=endpoints(o);return{x:p.start.x+dx,y:p.start.y+dy,x2:p.end.x+dx,y2:p.end.y+dy};}
  return {x:o.x+dx,y:o.y+dy,...(o.callout&&!o.callout.binding?{callout:{...o.callout,x:o.callout.x+dx,y:o.callout.y+dy}}:{})};
}
function resized(unit:LayoutUnit,width:number,height:number,axes:('width'|'height')[]):Partial<DeskObject>|null {
  const o=unit.object,b=unit.box;
  if(o.type==='line') {
    if(axes.some(key=>b[key]<epsilon&&Math.abs((key==='width'?width:height)-b[key])>epsilon))return null;
    const p=endpoints(o);
    return{x:b.x+(p.start.x>b.x+epsilon?width:0),y:b.y+(p.start.y>b.y+epsilon?height:0),
      x2:b.x+(p.end.x>b.x+epsilon?width:0),y2:b.y+(p.end.y>b.y+epsilon?height:0)};
  }
  if(axes.some(key=>(key==='width'?width:height)<1))return null;
  return Object.fromEntries(axes.map(key=>[key,key==='width'?width:height]));
}
const close=(a:number,b:number)=>Math.abs(a-b)<epsilon;
function sameBox(a:LayoutBox,b:LayoutBox,keys:(keyof LayoutBox)[]) {return keys.every(key=>close(a[key],b[key]));}
function referenceDependsOn(reference:LayoutUnit,unit:LayoutUnit) {
  const o=reference.object;
  return [o.attachment?.objectId,o.startBinding?.objectId,o.endBinding?.objectId].some(id=>id&&unit.members.includes(id));
}
// Geometry normalization may keep a line in place by detaching a binding.
// Alignment must preserve relationships on unselected objects as well.
function relationships(o:DeskObject) {
  return [o.attachment??null,o.startBinding??null,o.endBinding??null,
    o.startJunction??null,o.endJunction??null,o.callout?.binding??null,
    o.clipMembers??[],o.fileMembers??[],o.rulerMembers??[]].map(value=>JSON.stringify(value));
}
function fixedGeometry(o:DeskObject):number[] {
  if(o.type==='line'){const p=endpoints(o);return[p.start.x,p.start.y,p.end.x,p.end.y];}
  const b=alignmentBox(o);return[b.x,b.y,b.width,b.height];
}
/** Dependency groups for fallback trials. A line's opposite endpoints remain
 * separate unless moving a selected line/owner requires moving both together. */
function coupledGroups(scene:DeskObject[],units:LayoutUnit[]):number[][] {
  const parents=new Map<string,string>(),byId=new Map(scene.map(o=>[o.id,o]));
  const root=(node:string):string=>{let r=node;while(parents.has(r))r=parents.get(r)!;while(node!==r){const next=parents.get(node)!;parents.set(node,r);node=next;}return r;};
  const join=(a:string,b:string)=>{a=root(a);b=root(b);if(a!==b)parents.set(a,b);};
  const body=(id:string)=>`body:${id}`;
  const nodes=(o:DeskObject)=>o.type==='line'?[`start:${o.id}`,`end:${o.id}`]:[body(o.id)];
  const junctions=new Map<string,string>();
  for(const o of scene){
    if(o.attachment)join(body(o.id),body(o.attachment.objectId));
    if(o.callout?.binding)join(`callout:${o.id}`,body(o.callout.binding.objectId));
    if(o.type==='line')for(const side of ['start','end'] as const){
      const node=`${side}:${o.id}`,binding=o[side==='start'?'startBinding':'endBinding'],junction=o[side==='start'?'startJunction':'endJunction'];
      if(binding)join(node,body(binding.objectId));
      if(junction){const first=junctions.get(junction);if(first)join(node,first);else junctions.set(junction,node);}
    }
    // An unselected free ruler does not couple its papers along the free axis.
    // A selected ruler still joins its whole unit in the candidate loop below.
    const rulerMembers=o.type==='ruler'&&(o.rulerMode??'free')==='free'?[]:o.rulerMembers?.map(m=>m.id)??[];
    for(const id of [...o.clipMembers??[],...o.fileMembers??[],...rulerMembers]){
      const member=byId.get(id);if(!member)continue;
      for(const node of nodes(member))join(body(o.id),node);
      if(member.callout)join(body(o.id),`callout:${member.id}`);
    }
  }
  units.forEach((unit,i)=>{for(const id of unit.members){const o=byId.get(id);if(o)for(const node of nodes(o))join(`candidate:${i}`,node);}});
  const groups=new Map<string,number[]>();
  units.forEach((_,i)=>{const key=root(`candidate:${i}`),group=groups.get(key)??[];group.push(i);groups.set(key,group);});
  return [...groups.values()];
}
/** Pure planner: filter unsupported targets first, then commit all valid results as one batch. */
export function planAlignment(scene:DeskObject[],ids:string[],action:AlignAction,referenceId?:string):AlignPlan {
  const units=alignmentUnits(scene,ids),reference=referenceId?units.find(u=>u.id===referenceId||u.members.includes(referenceId)):undefined;
  const empty=(skipped=units.length):AlignPlan=>({operations:[],skipped,processed:0,failed:true});
  if(units.length<2 || referenceId&&!reference)return empty();
  const sizing=isSizeAction(action),distribution=isDistribution(action);
  const axes:('x'|'y')[]=action==='center'?['x','y']:['left','center-x','right','centers-x','gaps-x'].includes(action)?['x']:['y'];
  const sizeAxes:('width'|'height')[]=action==='size'?['width','height']:action==='width'?['width']:['height'];
  const targets=units.filter(u=>(distribution||u!==reference)&&(sizing?canSize(u,sizeAxes,scene):canMove(u,axes,scene))
    && (distribution||!reference||!referenceDependsOn(reference,u)));
  const considered=units.filter(u=>distribution||u!==reference);
  let skipped=considered.length-targets.length;
  if(!targets.length || distribution&&targets.length<3)return empty(skipped);
  const basis=reference?.box??union(units.map(u=>u.box));
  const candidates:{unit:LayoutUnit;patch:Partial<DeskObject>;desired:LayoutBox;keys:(keyof LayoutBox)[]}[]=[];
  if(distribution) {
    const axis=axes[0],dim=axis==='x'?'width':'height';
    const ordered=targets.map((u,index)=>({u,index})).sort((a,b)=>a.u.box[axis]-b.u.box[axis]||a.index-b.index).map(p=>p.u);
    const first=ordered[0].box,last=ordered.at(-1)!.box,n=ordered.length;
    const gap=(last[axis]+last[dim]-first[axis]-ordered.reduce((sum,u)=>sum+u.box[dim],0))/(n-1);
    const step=(last[axis]+last[dim]/2-first[axis]-first[dim]/2)/(n-1);
    let next=first[axis];
    for(let i=0;i<n;i++) {
      const u=ordered[i],b=u.box;
      const position=i===0?first[axis]:i===n-1?last[axis]:action.startsWith('centers')?first[axis]+first[dim]/2+step*i-b[dim]/2:next;
      const desired={...b,[axis]:position},delta=position-b[axis];
      candidates.push({unit:u,patch:translated(u.object,axis==='x'?delta:0,axis==='y'?delta:0),desired,keys:[axis]});
      next=position+b[dim]+gap;
    }
  } else if(sizing) {
    const width=reference?basis.width:Math.max(...targets.map(u=>u.box.width));
    const height=reference?basis.height:Math.max(...targets.map(u=>u.box.height));
    for(const u of targets) {
      const w=sizeAxes.includes('width')?width:u.box.width,h=sizeAxes.includes('height')?height:u.box.height;
      const patch=resized(u,w,h,sizeAxes);
      if(!patch){skipped++;continue;}
      candidates.push({unit:u,patch,desired:{...u.box,width:w,height:h},keys:['x','y',...sizeAxes]});
    }
  } else {
    for(const u of targets){const b=u.box;let dx=0,dy=0;
      if(action==='left')dx=basis.x-b.x;
      if(action==='right')dx=basis.x+basis.width-b.x-b.width;
      if(action==='top')dy=basis.y-b.y;
      if(action==='bottom')dy=basis.y+basis.height-b.y-b.height;
      if(action==='center-x'||action==='center')dx=basis.x+basis.width/2-b.x-b.width/2;
      if(action==='center-y'||action==='center')dy=basis.y+basis.height/2-b.y-b.height/2;
      candidates.push({unit:u,patch:translated(u.object,dx,dy),desired:{...b,x:b.x+dx,y:b.y+dy},keys:axes});
    }
  }
  const valid=candidates.filter(c=>{
    const okay=objectSchema.safeParse({...c.unit.object,...c.patch}).success
      && (!sizing || c.desired.width<=100000 && c.desired.height<=100000);
    if(!okay)skipped++;return okay;
  });
  const redistribute=(items:typeof candidates,skipped:number):AlignPlan=>{
    const plan=planAlignment(scene,items.map(c=>c.unit.id),action);
    return {...plan,skipped:skipped+plan.skipped};
  };
  if(distribution&&valid.length<candidates.length)return redistribute(valid,skipped);
  const makeOps=(items:typeof valid):Operation[]=>items.flatMap(c=>{
    const patch=Object.fromEntries(Object.entries(c.patch).filter(([key,value])=>{const original=c.unit.object[key as keyof DeskObject];return typeof value==='number'&&typeof original==='number'?!close(value,original):JSON.stringify(value)!==JSON.stringify(original);}));
    return Object.keys(patch).length?[{kind:'update' as const,id:c.unit.id,patch}]:[];
  });
  let accepted=valid;
  const originalRelationships=new Map(scene.map(o=>[o.id,relationships(o)]));
  const fixed=new Map(reference&&!distribution?scene.filter(o=>reference.members.includes(o.id)).map(o=>[o.id,fixedGeometry(o)]):[]);
  const violations=(objects:DeskObject[])=>{
    if(objects.length!==scene.length)return Infinity;
    let count=0;
    for(const o of objects){
      const original=originalRelationships.get(o.id);if(!original)return Infinity;
      count+=relationships(o).filter((value,i)=>value!==original[i]).length;
      const geometry=fixed.get(o.id);
      if(geometry)count+=fixedGeometry(o).filter((value,i)=>!close(value,geometry[i])).length;
    }
    return count;
  };
  const resolve=(items:typeof valid)=>{
    const patches=new Map(makeOps(items).flatMap(op=>op.kind==='update'?[[op.id,op.patch] as const]:[]));
    return resolveConnections(scene.map(o=>({...o,...patches.get(o.id)})),scene);
  };
  // Layout owners and bindings may normalize coordinates. Do not report a
  // successful alignment for a target that the existing model holds in place.
  while(accepted.length){
    const operations=makeOps(accepted);
    let resolved:DeskObject[];
    try{resolved=resolve(accepted);}catch{return empty();}
    const after=alignmentUnits(resolved,ids);
    const count=violations(resolved);
    if(count){
      // Test removing one candidate from the whole batch: objects joined by
      // bindings may need to move together and must not be tested in isolation.
      let keep=accepted,best=count;
      const improving=new Set<number>();
      for(let i=0;i<accepted.length;i++){
        const trial=accepted.filter((_,index)=>index!==i);
        try{
          const next=violations(resolve(trial));
          if(next<count)improving.add(i);
          if(next<best){keep=trial;best=next;}
        }catch{continue;}
        if(!best)break;
      }
      // Independent violations can be removed in one round. Validate their
      // combined removal before using it, so coupled targets remain protected.
      if(best&&improving.size>1){
        const trial=accepted.filter((_,index)=>!improving.has(index));
        try{const next=violations(resolve(trial));if(next<best){keep=trial;best=next;}}catch{/* Keep the best proven reduction. */}
      }
      // Several coupled targets may have to be removed together. If no single
      // omission helps, trial coupled groups together and recheck the batch.
      if(keep===accepted){
        const safeIndices=new Set(coupledGroups(scene,accepted.map(c=>c.unit)).flatMap(indices=>{
          try{return violations(resolve(indices.map(i=>accepted[i])))===0?indices:[];}catch{return [];}
        }));
        keep=accepted.filter((_,i)=>safeIndices.has(i));
        if(keep.length===accepted.length)return empty();
      }
      if(distribution)return redistribute(keep,skipped+accepted.length-keep.length);
      skipped+=accepted.length-keep.length;accepted=keep;continue;
    }
    const keep=accepted.filter(c=>{const actual=after.find(u=>u.id===c.unit.id);return !!actual&&sameBox(actual.box,c.desired,c.keys);});
    if(keep.length===accepted.length)return{operations,processed:accepted.length,skipped,failed:false};
    if(distribution)return redistribute(keep,skipped+accepted.length-keep.length);
    skipped+=accepted.length-keep.length;accepted=keep;
  }
  return empty(skipped);
}
