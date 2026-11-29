import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Desk, type Operation } from '../src/model';
import {alignmentUnits,alignmentBox,planAlignment} from '../src/alignment';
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

test('a locked clip is skipped while an independent target can still align',()=>{
 const d=setup([...cards,{kind:'add',object:{id:'clip',type:'clip',clipMembers:['a','b']}},{kind:'update',id:'clip',patch:{locked:true}}]);
 const p=apply(d,'left',['clip','c']);assert.equal(p.failed,false);assert.equal(p.skipped,1);
});

test('already-aligned geometry and unchanged sizes are normal no-ops without new history',()=>{
 const d=setup(cards.map(op=>op.kind==='add'?{...op,object:{...op.object,x:.1,width:200}}:op));
 const rev=d.revision,p=apply(d,'left'),q=apply(d,'width');
 assert.equal(p.failed,false);assert.equal(p.operations.length,0);assert.equal(q.operations.length,0);assert.equal(d.revision,rev);
});
