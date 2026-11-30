import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Desk } from '../src/model';
import { propertyEditable, propertyTargets } from '../src/property-selection';
import { propertyFieldPatch } from '../src/properties';

test('property policy respects effective clip modes, locks, QR modes and ownership',()=>{
 const d=new Desk();d.execute({operations:[
  {kind:'add',object:{id:'a',type:'text'}},
  {kind:'add',object:{id:'b',type:'text'}},
  {kind:'add',object:{id:'clip',type:'clip',clipMembers:['a','b'],clipAutoSize:true,clipOffsetMode:'percent'}},
  {kind:'add',object:{id:'ruler',type:'ruler',rulerMembers:[],width:480,height:36}},
 ]});
 let scene=d.snapshot();const clip=d.get('clip');
 assert.equal(propertyEditable(clip,'clipSize',scene,true),false);
 assert.equal(propertyEditable(clip,'clipOffset',scene,true),false);
 assert.equal(propertyEditable(clip,'clipOffsetPercent',scene,true),true);
 assert.equal(propertyEditable(d.get('a'),'text',scene,true),false);
 assert.deepEqual(propertyTargets([d.get('a'),clip,d.get('b')],'x',scene).map(o=>o.id),['clip']);
 assert.deepEqual(propertyTargets([d.get('a'),d.get('b')],'fill',scene).map(o=>o.id),['a','b']);
 d.execute({operations:[{kind:'update',id:'clip',patch:{locked:true}}]});scene=d.snapshot();
 assert.equal(propertyEditable(d.get('a'),'x',scene,true),false);
 assert.equal(propertyEditable(d.get('a'),'fontSize',scene,true),true);
 assert.equal(propertyEditable(d.get('ruler'),'rulerMaterial',scene,true),true);
});

test('callout style preserves each tail and fixed text fit restores the default',()=>{
 const d=new Desk();d.execute({operations:[
  {kind:'add',object:{id:'a',type:'text',callout:{x:10,y:20,style:'speech',binding:null}}},
  {kind:'add',object:{id:'b',type:'text',x:500,y:100}},
  {kind:'add',object:{id:'shape',type:'rect',textFit:'auto'}},
 ]});
 const a=propertyFieldPatch('calloutMode','thought',d.get('a'));
 const b=propertyFieldPatch('calloutMode','thought',d.get('b'));
 assert.equal(a.callout!.x,10);assert.equal(a.callout!.y,20);
 assert.notEqual(b.callout!.x,10);
 d.execute({operations:[{kind:'update',id:'a',patch:a},{kind:'update',id:'b',patch:b},{kind:'update',id:'shape',patch:propertyFieldPatch('textFit','fixed',d.get('shape'))}]});
 assert.equal(d.get('shape').textFit,undefined);
 d.undo();assert.equal(d.get('a').callout!.style,'speech');assert.equal(d.get('b').callout,undefined);
});
