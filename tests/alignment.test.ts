import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Desk, type Operation } from '../src/model';
import {alignmentUnits,alignmentBox,planAlignment} from '../src/alignment';
import {anchorPoint} from '../src/geometry';
function setup(operations:Operation[]){const d=new Desk();d.execute({snap:'exact',operations});return d;}
const cards:Operation[]=[
 {kind:'add',object:{id:'a',type:'text',x:0,y:100,width:100,height:100,text:'A',callout:{x:-500,y:-500}}},
 {kind:'add',object:{id:'b',type:'text',x:200,y:0,width:200,height:200,text:'B'}},
 {kind:'add',object:{id:'c',type:'rect',x:700,y:350,width:100,height:150}},
];
function apply(d:Desk,action:Parameters<typeof planAlignment>[2],ids=['a','b','c'],reference?:string){const p=planAlignment(d.snapshot(),ids,action,reference);if(p.operations.length)d.execute({actor:'human',snap:'exact',operations:p.operations});return p;}
test('align uses bodies without callout tails, reference stays fixed, one Undo restores all',()=>{
 const d=setup(cards);const before=d.snapshot();let p=apply(d,'left');assert.equal(p.failed,false);assert.equal(d.get('b').x,0);assert.equal(d.get('c').x,0);
 assert.equal(d.get('a').callout!.x,-500);d.undo();assert.deepEqual(d.snapshot(),before);
 p=apply(d,'center',['a','b','c'],'b');assert.equal(p.failed,false);assert.equal(d.get('b').x,200);assert.equal(d.get('b').y,0);
 assert.equal(d.get('a').x,250);assert.equal(d.get('a').y,50);assert.equal(d.get('a').callout!.x,-250);
});
test('equal centers and gaps keep outer objects fixed, including negative gaps',()=>{
 let d=setup(cards);apply(d,'centers-x');assert.equal(d.get('a').x,0);assert.equal(d.get('c').x,700);assert.equal(d.get('b').x,300);
 d=setup(cards);apply(d,'gaps-x');assert.equal(d.get('b').x,300);
 d=setup(cards.map(op=>op.kind==='add'?{...op,object:{...op.object,width:300,x:op.object.id==='a'?0:op.object.id==='b'?20:100}}:op));
 const p=apply(d,'gaps-x');assert.equal(p.failed,false);assert.equal(d.get('b').x,50);assert.equal(d.get('c').x,100);
});
test('size uses per-axis maxima and explicit reference, line orientation and zero-axis handling',()=>{
 const d=setup([...cards,{kind:'add',object:{id:'line',type:'line',x:200,y:400,x2:100,y2:300}},{kind:'add',object:{id:'flat',type:'line',x:0,y:600,x2:40,y2:600}}]);
 const p=apply(d,'size',['a','b','c','line','flat']);assert.equal(p.skipped,1);assert.equal(d.get('a').width,200);assert.equal(d.get('a').height,200);assert.equal(d.get('flat').y2,600);
 const line=d.get('line');assert.equal(line.x,300);assert.equal(line.x2,100);assert.equal(line.y,500);assert.equal(line.y2,300);
 const q=apply(d,'width',['a','flat'],'a');assert.equal(q.failed,false);assert.equal(alignmentBox(d.get('flat')).width,200);
});
test('containers are one unit, do not resize, and selected members are not moved twice',()=>{
 const d=setup([...cards,{kind:'add',object:{id:'clip',type:'clip',clipMembers:['a','b'],clipOffset:32}}]);
 assert.equal(alignmentUnits(d.snapshot(),['a','b','clip','c']).length,2);
 const before=alignmentUnits(d.snapshot(),['clip'])[0].box;
 const p=apply(d,'left',['a','clip','b','c'],'c');assert.equal(p.failed,false);
 const after=alignmentUnits(d.snapshot(),['clip'])[0].box;assert.ok(Math.abs(after.x-700)<1e-6);assert.ok(Math.abs((d.get('a').x)-(700-before.x))<1e-6);
 const q=apply(d,'width',['clip','c']);assert.equal(q.skipped,1);assert.equal(q.failed,false);
});
test('pins use their tips, attachments and ruler constraints are skipped without detaching',()=>{
 const d=setup([...cards,{kind:'label_add',id:'pin',seriesId:'series-1',x:600,y:600},
  {kind:'add',object:{id:'ruler',type:'ruler',x:900,y:100,width:500,height:36,rulerMode:'free',rulerMembers:[{id:'c',side:'after'}]}}]);
 const p=apply(d,'top',['a','b','pin']);assert.equal(p.failed,false);assert.equal(alignmentBox(d.get('pin')).y,0);
 const q=apply(d,'top',['a','c']);assert.equal(q.skipped,1);assert.equal(d.get('c').y,136);
 d.execute({operations:[{kind:'update',id:'pin',patch:{attachment:{objectId:'a',anchor:'top'}}}]});
 const r=apply(d,'left',['b','pin']);assert.equal(r.skipped,1);assert.equal(d.get('pin').attachment!.objectId,'a');
});

test('attached reference cannot be moved indirectly, while other valid targets still align',()=>{
 const d=setup([...cards,{kind:'label_add',id:'pin',seriesId:'series-1',x:0,y:0},
  {kind:'update',id:'pin',patch:{attachment:{objectId:'a',anchor:'top'}}}]);
 const before=alignmentBox(d.get('pin'));
 const p=apply(d,'left',['a','b','pin'],'pin');
 assert.equal(p.failed,false);assert.equal(p.skipped,1);assert.equal(d.get('a').x,0);
 assert.equal(d.get('b').x,before.x);assert.deepEqual(alignmentBox(d.get('pin')),before);
});

test('a complete clear file translates once and preserves explicit edits under a mouse lock',()=>{
 const d=setup([...cards,{kind:'add',object:{id:'file',type:'file',x:-24,y:0,width:900,height:600,fileMembers:['a','b'],text:'File'}}]);
 const units=alignmentUnits(d.snapshot(),['a','b','file','c']);assert.equal(units.length,2);
 const before=d.get('a'),fileBox=units.find(u=>u.id==='file')!.box;
 const p=apply(d,'right',['a','file','b','c'],'c');assert.equal(p.failed,false);
 const after=alignmentUnits(d.snapshot(),['file'])[0].box;
 assert.equal(after.x+after.width,800);assert.equal(d.get('a').x,before.x+after.x-fileBox.x);
 d.execute({operations:[{kind:'update',id:'file',patch:{locked:true}}]});
 const q=apply(d,'left',['file','c']);assert.equal(q.failed,false);assert.equal(d.get('file').locked,true);
});

test('indirectly connected reference skips only the cards that would move it',()=>{
 const d=setup([...cards,
  {kind:'label_add',id:'pin-a',seriesId:'series-1',x:0,y:0},
  {kind:'label_add',id:'pin-c',seriesId:'series-1',x:0,y:0},
  {kind:'update',id:'pin-a',patch:{attachment:{objectId:'a',anchor:'top'}}},
  {kind:'update',id:'pin-c',patch:{attachment:{objectId:'c',anchor:'top'}}},
  {kind:'add',object:{id:'reference',type:'line',x:0,y:0,x2:100,y2:0,
   startBinding:{objectId:'pin-a',anchor:'center'},endBinding:{objectId:'pin-c',anchor:'center'}}},
 ]);
 const before=d.snapshot(),reference=d.get('reference'),revision=d.revision;
 const p=apply(d,'left',['a','b','c','reference'],'reference');
 assert.equal(p.failed,false);assert.equal(p.skipped,2);assert.equal(p.processed,1);
 assert.deepEqual(p.operations.map(op=>'id' in op?op.id:undefined),['b']);
 assert.equal(d.get('b').x,alignmentBox(reference).x);
 for(const id of ['a','c','pin-a','pin-c','reference'])assert.deepEqual(d.get(id),before.find(o=>o.id===id));
 assert.equal(d.revision,revision+1);d.undo();assert.deepEqual(d.snapshot(),before);
});

test('a locked clip is skipped while an independent target can still align',()=>{
 const d=setup([...cards,{kind:'add',object:{id:'clip',type:'clip',clipMembers:['a','b']}},{kind:'update',id:'clip',patch:{locked:true}}]);
 const p=apply(d,'left',['clip','c']);assert.equal(p.failed,false);assert.equal(p.skipped,1);
});

for(const withReference of [true,false])test(`alignment preserves bindings at a filed junction (${withReference?'fixed reference':'selection bounds'})`,()=>{
 const d=setup([
  ...['a','c','ok'].map((id,i)=>({kind:'add' as const,object:{id,type:'rect' as const,x:[0,700,400][i],y:100,width:100,height:100}})),
  {kind:'label_add',id:'pa',seriesId:'series-1',x:0,y:0},
  {kind:'label_add',id:'pc',seriesId:'series-1',x:0,y:0},
  {kind:'update',id:'pa',patch:{attachment:{objectId:'a',anchor:'top'}}},
  {kind:'update',id:'pc',patch:{attachment:{objectId:'c',anchor:'top'}}},
 ]);
 const s=anchorPoint(d.get('pa'),'center'),e=anchorPoint(d.get('pc'),'center');
 d.execute({snap:'exact',operations:[
  {kind:'add',object:{id:'frozen',type:'line',x:s.x,y:s.y,x2:10,y2:10,startJunction:'j'}},
  {kind:'add',object:{id:'file',type:'file',x:-30,y:-30,width:200,height:200,fileMembers:['frozen']}},
  {kind:'add',object:{id:'ref',type:'line',x:s.x,y:s.y,x2:e.x,y2:e.y,startJunction:'j',
   startBinding:{objectId:'pa',anchor:'center'},endBinding:{objectId:'pc',anchor:'center'}}},
 ]});
 const before=d.snapshot(),revision=d.revision;
 const p=apply(d,withReference?'left':'right',withReference?['a','c','ok','ref']:['a','c','ok'],withReference?'ref':undefined);
 assert.equal(p.failed,false);assert.equal(p.skipped,withReference?2:1);
 assert.deepEqual(p.operations.map(op=>'id'in op?op.id:undefined),['ok']);
 assert.equal(d.get('ok').x,withReference?s.x:700);
 for(const id of ['a','c','pa','pc','ref','frozen','file'])assert.deepEqual(d.get(id),before.find(o=>o.id===id));
 assert.equal(d.revision,revision+1);d.undo();assert.deepEqual(d.snapshot(),before);
});

test('already-aligned geometry and unchanged sizes are normal no-ops without new history',()=>{
 const d=setup(cards.map(op=>op.kind==='add'?{...op,object:{...op.object,x:.1,width:200}}:op));
 const rev=d.revision,p=apply(d,'left'),q=apply(d,'width');
 assert.equal(p.failed,false);assert.equal(p.operations.length,0);assert.equal(q.operations.length,0);assert.equal(d.revision,rev);
});

for(const action of ['centers-x','gaps-x'] as const)for(const count of [3,4])
test(`${action} recalculates spacing and minimum count after excluding a relationship-changing target (${count})`,()=>{
 const d=setup(['a','b','c','d'].map((id,i)=>({kind:'add' as const,object:{id,type:'rect' as const,x:[0,100,360,900][i],y:0,width:100,height:100}})));
 d.execute({snap:'exact',operations:[
  {kind:'add',object:{id:'line',type:'line',x:150,y:0,x2:280,y2:80,startBinding:{objectId:'b',anchor:'top'}}},
  {kind:'add',object:{id:'file',type:'file',x:120,y:-40,width:200,height:200,fileMembers:['line']}},
 ]});
 const before=d.snapshot(),revision=d.revision;
 const p=apply(d,action,count===4?['a','b','c','d']:['a','b','d']);
 assert.equal(p.skipped,1);assert.deepEqual(d.get('line'),before.find(o=>o.id==='line'));
 if(count===4){
  assert.equal(p.failed,false);assert.equal(p.processed,3);assert.equal(d.get('c').x,450);
  assert.equal(d.get('a').x,0);assert.equal(d.get('b').x,100);assert.equal(d.get('d').x,900);
  assert.equal(d.revision,revision+1);d.undo();assert.deepEqual(d.snapshot(),before);
 }else{
  assert.equal(p.failed,true);assert.equal(p.processed,0);assert.equal(p.operations.length,0);
  assert.equal(d.revision,revision);assert.deepEqual(d.snapshot(),before);
 }
});

test('safe targets that share a junction move together when an unrelated unsafe target is excluded',()=>{
 const d=setup(['ref','a','b','c','ok'].map((id,i)=>({kind:'add' as const,object:{id,type:'rect' as const,x:[0,100,100,300,500][i],y:0,width:100,height:100}})));
 d.execute({snap:'exact',operations:[
  ...['a','b','c'].map(id=>({kind:'add' as const,object:{id:'l'+id,type:'line' as const,x:d.get(id).x+50,y:0,x2:280,y2:80,
   startBinding:{objectId:id,anchor:'top' as const},...(id!=='c'?{startJunction:'joint'}:{})}})),
  {kind:'add',object:{id:'file',type:'file',x:250,y:-40,width:200,height:200,fileMembers:['lc']}},
 ]});
 const before=d.snapshot(),p=apply(d,'left',['ref','a','b','c','ok'],'ref');
 assert.equal(p.failed,false);assert.equal(p.skipped,1);
 assert.deepEqual(p.operations.map(op=>'id'in op?op.id:undefined),['a','b','ok']);
 for(const id of ['a','b','ok'])assert.equal(d.get(id).x,0);
 for(const id of ['la','lb','lc'])assert.deepEqual(d.get(id).startBinding,before.find(o=>o.id===id)!.startBinding);
 assert.deepEqual(d.get('c'),before.find(o=>o.id==='c'));d.undo();assert.deepEqual(d.snapshot(),before);
});

test('fixed reference line cannot flip endpoints inside the same bounding rectangle',()=>{
 const d=setup([
  {kind:'add',object:{id:'a',type:'rect',x:-100,y:0,width:200,height:100}},
  {kind:'add',object:{id:'b',type:'rect',x:100,y:200,width:100,height:100}},
  {kind:'add',object:{id:'ok',type:'rect',x:500,y:400,width:100,height:100}},
  {kind:'label_add',id:'pa',seriesId:'series-1',x:0,y:0},
  {kind:'label_add',id:'pb',seriesId:'series-1',x:0,y:0},
  {kind:'update',id:'pa',patch:{attachment:{objectId:'a',anchor:'top'}}},
  {kind:'update',id:'pb',patch:{attachment:{objectId:'b',anchor:'left'}}},
  {kind:'add',object:{id:'ref',type:'line',x:0,y:0,x2:100,y2:100,
   startBinding:{objectId:'pa',anchor:'center'},endBinding:{objectId:'pb',anchor:'center'}}},
 ]);
 const before=d.snapshot(),p=apply(d,'left',['ref','a','b','ok'],'ref');
 assert.equal(p.failed,false);assert.equal(p.skipped,2);
 assert.deepEqual(p.operations.map(op=>'id'in op?op.id:undefined),['ok']);assert.equal(d.get('ok').x,0);
 for(const id of ['a','b','pa','pb','ref'])assert.deepEqual(d.get(id),before.find(o=>o.id===id));
 d.undo();assert.deepEqual(d.snapshot(),before);
});

test('independent targets still align when several coupled targets must be excluded together',()=>{
 const d=setup(['a','b','ok'].map((id,i)=>({kind:'add' as const,object:{id,type:'rect' as const,x:i===2?500:100,y:0,width:100,height:100}})));
 d.execute({snap:'exact',operations:['la','lb','ref'].map((id,i)=>({kind:'add' as const,object:{
  id,type:'line' as const,x:150,y:0,x2:40,y2:80,startJunction:'j',
  ...(i<2?{startBinding:{objectId:i===0?'a':'b',anchor:'top' as const}}:{}),
 }}))});
 const before=d.snapshot(),revision=d.revision,p=apply(d,'left',['ref','a','b','ok'],'ref');
 assert.equal(p.failed,false);assert.equal(p.skipped,2);assert.equal(p.processed,1);
 assert.deepEqual(p.operations.map(op=>'id'in op?op.id:undefined),['ok']);assert.equal(d.get('ok').x,40);
 for(const id of ['a','b','la','lb','ref'])assert.deepEqual(d.get(id),before.find(o=>o.id===id));
 assert.equal(d.revision,revision+1);d.undo();assert.deepEqual(d.snapshot(),before);
});

test('fallback preserves an independent safe junction group while excluding an unsafe group',()=>{
 const d=setup(['a','b','c','d','ok'].map((id,i)=>({kind:'add' as const,object:{id,type:'rect' as const,x:[100,100,300,300,500][i],y:0,width:100,height:100}})));
 d.execute({snap:'exact',operations:[
  ...['a','b','c','d'].map((id,i)=>({kind:'add' as const,object:{id:'l'+id,type:'line' as const,x:i<2?150:350,y:0,x2:40,y2:80,
   startBinding:{objectId:id,anchor:'top' as const},startJunction:i<2?'j':'k'}})),
  {kind:'add',object:{id:'ref',type:'line',x:150,y:0,x2:40,y2:80,startJunction:'j'}},
 ]});
 const before=d.snapshot(),p=apply(d,'left',['ref','a','b','c','d','ok'],'ref');
 assert.equal(p.failed,false);assert.equal(p.skipped,2);assert.equal(p.processed,3);
 assert.deepEqual(p.operations.map(op=>'id'in op?op.id:undefined),['c','d','ok']);
 for(const id of ['c','d','ok'])assert.equal(d.get(id).x,40);
 for(const id of ['la','lb','lc','ld'])assert.deepEqual(d.get(id).startBinding,before.find(o=>o.id===id)!.startBinding);
 for(const id of ['a','b','ref'])assert.deepEqual(d.get(id),before.find(o=>o.id===id));
 d.undo();assert.deepEqual(d.snapshot(),before);
});

test('an unselected free ruler does not couple independent movement along its axis',()=>{
 const d=setup([
  ...['a','b','ok'].map((id,i)=>({kind:'add' as const,object:{id,type:'rect' as const,x:i===2?500:100,y:36,width:100,height:100}})),
  {kind:'add',object:{id:'ruler',type:'ruler',x:0,y:0,width:800,height:36,rulerMode:'free',rulerMembers:['a','b','ok'].map(id=>({id,side:'after' as const}))}},
 ]);
 d.execute({snap:'exact',operations:['la','lb','ref'].map((id,i)=>({kind:'add' as const,object:{
  id,type:'line' as const,x:150,y:36,x2:40,y2:80,startJunction:'j',
  ...(i<2?{startBinding:{objectId:i===0?'a':'b',anchor:'top' as const}}:{}),
 }}))});
 const before=d.snapshot(),p=apply(d,'left',['ref','a','b','ok'],'ref');
 assert.equal(p.failed,false);assert.equal(p.skipped,2);assert.equal(p.processed,1);
 assert.deepEqual(p.operations.map(op=>'id'in op?op.id:undefined),['ok']);assert.equal(d.get('ok').x,40);
 for(const id of ['a','b','la','lb','ref','ruler'])assert.deepEqual(d.get(id),before.find(o=>o.id===id));
 d.undo();assert.deepEqual(d.snapshot(),before);
});
