import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openTestDesk } from './desk-browser';

test('multiple properties aggregate, commit one field atomically and preserve drafts and content', {timeout:60_000}, async()=>{
 const {page,call,close,errors}=await openTestDesk('multiple-properties');
 try {
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'a',type:'text',x:20,y:30,width:200,height:120,text:'Keep A',fontSize:24,fill:'#ff0000'}},
   {kind:'add',object:{id:'b',type:'text',x:400,y:60,width:300,height:160,text:'Keep B',fontSize:32,fill:'#00ff00'}},
   {kind:'add',object:{id:'c',type:'text',text:'Unselected',fontSize:18}},
  ]});
  await call('desk_select',{ids:['a','b']});
  const form=page.locator('#properties'), size=form.locator('[name=fontSize]');
  assert.equal(await size.getAttribute('placeholder'),'---');
  assert.equal(await size.inputValue(),'');
  assert.equal(await form.locator('[name=text]').isVisible(),false);
  assert.equal(await page.locator('#color-controls [data-color-role=fill] .color-value').textContent(),'#------');
  await page.locator('#color-controls [data-color-role=fill]').click();
  await page.locator('.palette-fill.visible .pcr-swatches button:visible').first().click();
  assert.equal((await call('desk_get',{id:'a'})).fill,(await call('desk_get',{id:'b'})).fill);
  await call('desk_undo');
  await page.screenshot({path:'/tmp/tabletop-v030-a-multiple-properties.png'});
  const revision=(await call('desk_summary')).revision;
  await size.focus();await size.press('Enter');
  assert.equal((await call('desk_summary')).revision,revision);
  await size.fill('40');await size.press('Enter');await size.press('Tab');
  assert.equal((await call('desk_summary')).revision,revision+1);
  assert.equal((await call('desk_get',{id:'a'})).fontSize,40);
  assert.equal((await call('desk_get',{id:'b'})).fontSize,40);
  assert.equal((await call('desk_get',{id:'c'})).fontSize,18);
  assert.equal((await call('desk_get',{id:'b'})).text,'Keep B');
  await call('desk_undo');assert.equal((await call('desk_get',{id:'a'})).fontSize,24);assert.equal((await call('desk_get',{id:'b'})).fontSize,32);
  const x=form.locator('[name=x]');await x.fill('100');await x.press('Enter');
  assert.equal((await call('desk_get',{id:'a'})).x,100);assert.equal((await call('desk_get',{id:'b'})).x,100);
  await size.fill('55');
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{y:80}}]});
  assert.equal(await size.inputValue(),'55');await size.press('Enter');assert.equal((await call('desk_get',{id:'b'})).fontSize,55);
  await size.fill('66');await call('desk_execute',{operations:[{kind:'update',id:'b',patch:{fontSize:70}}]});await size.press('Enter');
  assert.equal((await call('desk_get',{id:'a'})).fontSize,55);assert.equal((await call('desk_get',{id:'b'})).fontSize,70);
  await size.fill('77');await call('desk_select',{ids:['c']});await size.press('Tab');assert.equal((await call('desk_get',{id:'c'})).fontSize,18);
  await call('desk_select',{ids:['a','b']});await form.locator('[name=height]').fill('0');await form.locator('[name=height]').press('Enter');
  assert.equal((await call('desk_get',{id:'a'})).height,120);assert.equal((await call('desk_get',{id:'b'})).height,160);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('mixed line pickers, pin exclusions, mode restrictions and clipboard-independent colors', {timeout:60_000}, async()=>{
 const {page,call,close,errors}=await openTestDesk('multiple-property-types');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'l1',type:'line',x:10,y:10,x2:100,y2:100,dash:'solid',endMarker:'arrow'}},
   {kind:'add',object:{id:'l2',type:'line',x:200,y:20,x2:300,y2:120,dash:'dashed',endMarker:'none',fixedWidth:true}},
   {kind:'add',object:{id:'t',type:'text',text:'Text'}},
   {kind:'add',object:{id:'qr',type:'link',url:'https://example.com',linkDisplay:'qr'}},
   {kind:'label_add',id:'pin',seriesId:'series-1',x:20,y:20},
  ]});
  await call('desk_select',{ids:['l1','l2']});
  const form=page.locator('#properties');
  assert.equal(await form.locator('[name=dash]').inputValue(),'');
  assert.equal(await form.locator('[name=dash]').locator('..').locator('..').locator('.number-preset-menu').textContent(),'---');
  const x2=form.locator('[name=x2]');await x2.fill('500');await x2.press('Enter');
  assert.equal((await call('desk_get',{id:'l1'})).x2,500);assert.equal((await call('desk_get',{id:'l2'})).x2,500);
  const dash=form.locator('[name=dash]');await dash.locator('..').locator('.number-preset-menu').click();
  await page.locator('.number-preset-palette:popover-open [data-value=dotted]').click();
  assert.equal((await call('desk_get',{id:'l1'})).dash,'dotted');assert.equal((await call('desk_get',{id:'l2'})).dash,'dotted');
  await call('desk_select',{ids:['t','pin']});
  assert.equal(await form.locator('[name=fontSize]').isVisible(),false);
  assert.equal(await page.locator('#color-controls [data-color-role=fill]').isVisible(),false);
  assert.equal(await form.locator('[name=x]').isVisible(),true);
  await call('desk_select',{ids:['t','qr']});assert.equal(await form.locator('[name=fontSize]').isVisible(),false);
  await call('desk_select',{ids:['t']});assert.equal(await form.locator('[name=text]').isVisible(),true);assert.equal(await form.locator('[name=fontSize]').isVisible(),true);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('selected clip suppresses paper coordinates and preserves paper-relative layout with one Undo', {timeout:60_000}, async()=>{
 const {page,call,close,errors}=await openTestDesk('multiple-property-clip');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'a',type:'text',x:100,y:100,text:'A'}},
   {kind:'add',object:{id:'b',type:'text',x:500,y:100,text:'B'}},
   {kind:'add',object:{id:'clip',type:'clip',clipMembers:['a','b'],clipOffset:32}},
  ]});
  const before=await call('desk_get',{id:'clip'}), a=await call('desk_get',{id:'a'}), b=await call('desk_get',{id:'b'});
  await call('desk_select',{ids:['a','clip','b']});
  const x=page.locator('#properties [name=x]');await x.fill(String(before.x+200));await x.press('Enter');
  assert.ok(Math.abs((await call('desk_get',{id:'a'})).x-a.x-200)<1e-8);assert.ok(Math.abs((await call('desk_get',{id:'b'})).x-b.x-200)<1e-8);
  await call('desk_undo');assert.equal((await call('desk_get',{id:'a'})).x,a.x);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('container settings and callout styles preserve individual content and survive save/load', {timeout:60_000}, async()=>{
 const {page,call,close,errors}=await openTestDesk('multiple-property-settings');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'c1',type:'clip',clipMembers:[],clipAutoSize:false,clipOffset:16}},
   {kind:'add',object:{id:'c2',type:'clip',clipMembers:[],clipAutoSize:true,clipOffset:32}},
   {kind:'add',object:{id:'r1',type:'ruler',width:480,height:36,rulerMembers:[],rulerMaterial:'steel'}},
   {kind:'add',object:{id:'r2',type:'ruler',x:600,width:480,height:36,rulerMembers:[],rulerMaterial:'bamboo'}},
   {kind:'add',object:{id:'a',type:'text',text:'Keep A',callout:{x:10,y:20,style:'speech'}}},
   {kind:'add',object:{id:'b',type:'text',x:800,text:'Keep B',callout:{x:900,y:500,style:'leader'}}},
  ]});
  const form=page.locator('#properties');
  await call('desk_select',{ids:['c1','c2']});
  assert.equal(await form.locator('[name=clipSize]').isVisible(),false);
  const offset=form.locator('[name=clipOffset]');assert.equal(await offset.getAttribute('placeholder'),'---');await offset.fill('64');await offset.press('Enter');
  assert.equal((await call('desk_get',{id:'c1'})).clipOffset,64);assert.equal((await call('desk_get',{id:'c2'})).clipOffset,64);
  await call('desk_select',{ids:['r1','r2']});
  const material=form.locator('[name=rulerMaterial]');await material.locator('..').locator('.number-preset-menu').click();
  await page.locator('.number-preset-palette:popover-open [data-value=acrylic]').click();
  assert.equal((await call('desk_get',{id:'r1'})).rulerMaterial,'acrylic');assert.equal((await call('desk_get',{id:'r2'})).rulerMaterial,'acrylic');
  await call('desk_select',{ids:['a','b']});
  const style=form.locator('[name=calloutMode]');await style.locator('..').locator('.number-preset-menu').click();
  await page.locator('.number-preset-palette:popover-open [data-value=thought]').click();
  const a=await call('desk_get',{id:'a'}),b=await call('desk_get',{id:'b'});
  assert.equal(a.callout.style,'thought');assert.equal(a.callout.x,10);assert.equal(b.callout.style,'thought');assert.equal(b.callout.x,900);
  assert.equal(a.text,'Keep A');assert.equal(b.text,'Keep B');
  const saved=await call('desk_save',{filename:'multiple-properties-'+Date.now()+'.tabletop'});
  const current=await call('desk_summary');
  await call('desk_load',{path:saved.path,confirm:true,expectedSessionId:current.sessionId,expectedRevision:current.revision});
  assert.deepEqual((await call('desk_get',{id:'a'})).callout,a.callout);
  assert.deepEqual((await call('desk_get',{id:'b'})).callout,b.callout);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('an open property preset cannot change a replacement selection or overwrite external field changes', {timeout:60_000}, async()=>{
 const {page,call,close,errors}=await openTestDesk('property-preset-conflicts');
 try {
  await call('desk_execute',{operations:['a','b','c','d'].map((id,i)=>({kind:'add',object:{id,type:'text',text:id,x:i*250,fontSize:18+i*2}}))});
  const menu=page.locator('#properties [name=fontSize]').locator('..').locator('.number-preset-menu');
  const choice=(value:number)=>page.locator(`.number-preset-palette:popover-open [data-value="${value}"]`);
  await call('desk_select',{ids:['a','b']});await menu.click();
  await call('desk_select',{ids:['c','d']});await choice(48).click();
  assert.equal((await call('desk_get',{id:'c'})).fontSize,22);assert.equal((await call('desk_get',{id:'d'})).fontSize,24);
  await call('desk_select',{ids:['a','b']});await menu.click();
  await call('desk_execute',{operations:[{kind:'update',id:'b',patch:{fontSize:30}}]});await choice(64).click();
  assert.equal((await call('desk_get',{id:'a'})).fontSize,18);assert.equal((await call('desk_get',{id:'b'})).fontSize,30);
  await menu.click();await call('desk_execute',{operations:[{kind:'update',id:'b',patch:{y:200}}]});await choice(48).click();
  assert.equal((await call('desk_get',{id:'a'})).fontSize,48);assert.equal((await call('desk_get',{id:'b'})).fontSize,48);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('wayfinder stroke and clip fill colors apply to every supported selected object', {timeout:60_000}, async()=>{
 const {page,call,close,errors}=await openTestDesk('property-color-targets');
 try {
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'w',type:'wayfinder',x:200,y:100}},
   {kind:'add',object:{id:'t',type:'text',text:'Text'}},
   {kind:'add',object:{id:'c1',type:'clip',clipMembers:[],fill:'#ff0000'}},
   {kind:'add',object:{id:'c2',type:'clip',clipMembers:[],fill:'#00ff00'}},
  ]});
  await call('desk_select',{ids:['w','t']});await page.locator('#color-controls [data-color-role=stroke]').click();
  await page.locator('.palette-stroke.visible .pcr-swatches button:visible').first().click();
  assert.equal((await call('desk_get',{id:'w'})).stroke,(await call('desk_get',{id:'t'})).stroke);
  assert.notEqual((await call('desk_get',{id:'w'})).stroke,'#334155');
  await call('desk_select',{ids:['c1','c2']});
  const fill=page.locator('#color-controls [data-color-role=fill]');assert.equal(await fill.isVisible(),true);await fill.click();
  await page.locator('.palette-fill.visible .pcr-swatches button:visible').first().click();
  assert.equal((await call('desk_get',{id:'c1'})).fill,(await call('desk_get',{id:'c2'})).fill);
  await call('desk_undo');assert.equal((await call('desk_get',{id:'c1'})).fill,'#ff0000');assert.equal((await call('desk_get',{id:'c2'})).fill,'#00ff00');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('ruler-constrained coordinates are absent from multiple-selection properties', {timeout:60_000}, async()=>{
 const {page,call,close,errors}=await openTestDesk('property-ruler-axis');
 try {
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'p',type:'text',x:20,y:100}},
   {kind:'add',object:{id:'t',type:'text',x:800,y:110}},
   {kind:'add',object:{id:'r',type:'ruler',x:0,y:40,width:600,height:36,rulerMode:'free',rulerMembers:[{id:'p',side:'after'}]}},
  ]});
  await call('desk_select',{ids:['p','t']});
  const x=page.locator('#properties [name=x]'),y=page.locator('#properties [name=y]');
  assert.equal(await y.isVisible(),false);assert.equal(await x.isVisible(),true);
  await x.fill('200');await x.press('Enter');assert.equal((await call('desk_get',{id:'p'})).x,200);assert.equal((await call('desk_get',{id:'t'})).x,200);
  await call('desk_execute',{operations:[{kind:'update',id:'r',patch:{rulerMode:'gap'}}]});assert.equal(await x.isVisible(),false);
  await call('desk_select',{ids:['p','r']});assert.equal(await x.isVisible(),true);assert.equal(await y.isVisible(),true);
  const oldR=await call('desk_get',{id:'r'}),oldP=await call('desk_get',{id:'p'});
  await y.fill(String(oldR.y+200));await y.press('Enter');
  assert.equal((await call('desk_get',{id:'r'})).y,oldR.y+200);assert.equal((await call('desk_get',{id:'p'})).y,oldP.y+200);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});
