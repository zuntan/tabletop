import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Desk} from '../src/model';
import {constrainLineAngle,acceptsLineAngle,lineAngleStep} from '../src/line-angle';
import {snapLinePoint} from '../src/continuous-lines';
import {gestureOperations,gesturePreview,endpointSnap,type Gesture} from '../src/diagram-gestures';
import {endpoints} from '../src/geometry';
import {connectorViewEndpoints} from '../src/connector-view';
const grid={enabled:true,interval:24,origin:{x:0,y:0}};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('Ctrl selects 90 degrees, Ctrl+Shift selects 15, and projection works in all quadrants',()=>{
 assert.equal(lineAngleStep({ctrlKey:false,shiftKey:true}),0);
 assert.equal(lineAngleStep({ctrlKey:true,shiftKey:false}),90);
 assert.equal(lineAngleStep({ctrlKey:true,shiftKey:true}),15);
 const origin={x:13,y:7};
 for(const angle of [0,15,30,45,60,75,90,135,180,225,270,315]){
  const raw={x:origin.x+100*Math.cos((angle+2)*Math.PI/180),y:origin.y+100*Math.sin((angle+2)*Math.PI/180)};
  const p=constrainLineAngle(origin,raw,15),r=angle*Math.PI/180;
  near((p.x-origin.x)*Math.sin(r)-(p.y-origin.y)*Math.cos(r),0);
  assert.equal(acceptsLineAngle(origin,raw,p,15),true);
 }
 assert.deepEqual(constrainLineAngle(origin,{x:113,y:17},90),{x:113,y:7});
 assert.deepEqual(constrainLineAngle(origin,{x:17,y:107},90),{x:13,y:107});
 assert.deepEqual(constrainLineAngle(origin,origin,15),origin);
 assert.equal(acceptsLineAngle(origin,{x:113,y:17},{x:-100,y:7},90),false);
});

test('angle priority bypasses grid and incompatible nearer anchors, including Alt and line endpoints',()=>{
 const d=new Desk();d.execute({operations:[
  {kind:'add',object:{id:'bad',type:'rect',x:103,y:7,width:40,height:40}},
  {kind:'add',object:{id:'good',type:'rect',x:115,y:5,width:40,height:40}},
 ]});
 const angle={origin:{x:3,y:5},step:90 as const},raw={x:103,y:9};
 const snapped=snapLinePoint(raw,d.snapshot(),1,grid,false,angle);
 assert.deepEqual(snapped.binding,{objectId:'good',anchor:'top-left'});assert.deepEqual(snapped.point,{x:115,y:5});
 const alt=snapLinePoint(raw,d.snapshot(),1,grid,true,angle);
 assert.deepEqual(alt,{point:{x:103,y:5}});
 assert.deepEqual(snapLinePoint(raw,[],1,grid,false,angle),alt);
 assert.deepEqual(snapLinePoint(raw,[],1,grid,true),{point:raw});
 d.execute({operations:[{kind:'add',object:{id:'line',type:'line',x:110,y:5,x2:200,y2:65}}]});
 assert.deepEqual(snapLinePoint(raw,[d.get('line')],1,grid,false,angle).endpoint,{id:'line',side:'start'});
});

function drag(d:Desk,side:'start'|'end',step:0|15|90,detach=false):Gesture{
 const scene=d.snapshot(),o=d.get('line');return {mode:side,start:endpoints(o)[side],screen:{x:0,y:0},
  originals:[o],scene,preview:scene,revision:d.revision,camera:{x:0,y:0},additive:[],grid:true,gridSettings:grid,angleStep:step,detach};
}
for(const side of ['start','end'] as const)test(`endpoint ${side} keeps opposite end fixed and commits the preview exactly with Undo`,()=>{
 const d=new Desk();d.execute({operations:[{kind:'add',object:{id:'line',type:'line',x:13,y:7,x2:213,y2:107}}]});
 const before=d.snapshot(),g=drag(d,side,90),p=side==='end'?{x:253,y:23}:{x:16,y:89};
 const preview=gesturePreview(g,p,.4),resolved=endpoints(preview[0]);
 if(side==='end'){assert.deepEqual(resolved.start,{x:13,y:7});near(resolved.end.y,7);}
 else{assert.deepEqual(resolved.end,{x:213,y:107});near(resolved.start.y,107);}
 d.execute({actor:'human',snap:'exact',operations:gestureOperations(g,p,.4)});assert.deepEqual(d.snapshot(),preview);
 d.undo();assert.deepEqual(d.snapshot(),before);
 const free=gesturePreview({...g,angleStep:0},p,2);assert.notDeepEqual(endpoints(free[0]),resolved);
});

test('angle-constrained joined endpoint follows existing junction rules; Alt detaches without losing angle',()=>{
 const d=new Desk();d.execute({operations:[
  {kind:'add',object:{id:'line',type:'line',x:13,y:7,x2:113,y2:107,endJunction:'j'}},
  {kind:'add',object:{id:'peer',type:'line',x:113,y:107,x2:313,y2:207,startJunction:'j'}},
 ]});
 const g=drag(d,'end',90),p={x:253,y:30},preview=gesturePreview(g,p,2);
 const moved=preview.find(o=>o.id==='line')!,peer=preview.find(o=>o.id==='peer')!;
 near(moved.y2!,7);near(peer.y,7);assert.equal(peer.x2,313);assert.equal(peer.y2,207);
 const detached=gesturePreview({...g,detach:true},p,2);
 near(detached.find(o=>o.id==='line')!.y2!,7);assert.deepEqual(detached.find(o=>o.id==='peer')&&endpoints(detached.find(o=>o.id==='peer')!),endpoints(d.get('peer')));
 const locked={...g,originals:[{...d.get('line'),locked:true}]};assert.deepEqual(gestureOperations(locked,p,1),[]);
 d.execute({operations:[{kind:'add',object:{id:'file',type:'file',x:0,y:0,width:400,height:300,fileMembers:['line','peer']}}]});
 assert.deepEqual(gestureOperations(drag(d,'end',90),p,1),[]);
});

test('endpoint target resolver and preview use the same angle-compatible connection',()=>{
 const d=new Desk();d.execute({operations:[
  {kind:'add',object:{id:'line',type:'line',x:3,y:5,x2:53,y2:50}},
  {kind:'add',object:{id:'bad',type:'rect',x:103,y:7,width:40,height:40}},
  {kind:'add',object:{id:'good',type:'rect',x:115,y:5,width:40,height:40}},
 ]});
 const g=drag(d,'end',90),p={x:103,y:9};
 const snap=endpointSnap(g,d.get('line'),p,1),preview=gesturePreview(g,p,1).find(o=>o.id==='line')!;
 assert.equal(snap.shape?.binding.objectId,'good');assert.deepEqual(preview.endBinding,snap.shape!.binding);
 near(preview.x2!,snap.position.x);near(preview.y2!,snap.position.y);
});

for(const side of ['start','end'] as const)test(`dragging a pin-bound ${side} uses the visible handle position before detaching`,()=>{
 for(const zoom of [.5,2]){
  const d=new Desk();d.execute({operations:[
   {kind:'label_add',id:'pin',seriesId:'series-1',x:100,y:100},
   {kind:'add',object:{id:'line',type:'line',x:side==='start'?118:300,y:side==='start'?124:200,
    x2:side==='end'?118:300,y2:side==='end'?124:200,
    ...(side==='start'?{startBinding:{objectId:'pin',anchor:'center' as const}}:{endBinding:{objectId:'pin',anchor:'center' as const}})}},
  ]});
  const before=d.snapshot(),g=drag(d,side,90,true);
  g.start=connectorViewEndpoints(d.get('line'),g.scene,zoom)[side];
  const p={x:120,y:210},preview=gesturePreview(g,p,zoom),line=preview.find(o=>o.id==='line')!;
  const points=endpoints(line);near(points[side].x,120);near(points[side].y,200);
  assert.deepEqual(points[side==='start'?'end':'start'],{x:300,y:200});
  assert.equal(line[side==='start'?'startBinding':'endBinding'],null);
  d.execute({actor:'human',snap:'exact',operations:gestureOperations(g,p,zoom)});assert.deepEqual(d.snapshot(),preview);
  d.undo();assert.deepEqual(d.snapshot(),before);
 }
});

test('joined endpoints inherit a pin anchor for display and angle-compatible candidate selection',()=>{
 const d=new Desk();d.execute({operations:[
  {kind:'label_add',id:'pin',seriesId:'series-1',x:100,y:100},
  {kind:'add',object:{id:'bound',type:'line',x:0,y:50,x2:118,y2:124,endBinding:{objectId:'pin',anchor:'center'},endJunction:'j'}},
  {kind:'add',object:{id:'joined',type:'line',x:118,y:124,x2:300,y2:160,startJunction:'j'}},
  {kind:'add',object:{id:'line',type:'line',x:0,y:124,x2:50,y2:200}},
 ]});
 const scene=d.snapshot();
 for(const zoom of [.5,2])assert.deepEqual(connectorViewEndpoints(d.get('joined'),scene,zoom).start,connectorViewEndpoints(d.get('bound'),scene,zoom).end);
 const g=drag(d,'end',90),target=endpointSnap(g,d.get('line'),{x:118,y:124},2);
 assert.equal(target.line,null);assert.equal(target.shape,null);assert.deepEqual(target.position,{x:118,y:124});
});
