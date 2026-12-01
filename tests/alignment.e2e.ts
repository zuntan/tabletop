import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openTestDesk} from './desk-browser';
async function point(page:any,x:number,y:number){return page.locator('#viewport').evaluate((el:any,p:any)=>{const v=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());return{x:v.x,y:v.y};},{x,y});}

test('alignment panel keeps selection, sets an animated reference on click, and applies one undoable action', {timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('align-panel');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'a',type:'rect',text:'A',x:40,y:100,width:140,height:100}},
   {kind:'add',object:{id:'b',type:'rect',text:'B',x:300,y:60,width:200,height:160}},
   {kind:'add',object:{id:'c',type:'text',text:'C',x:600,y:250,width:140,height:100}},
  ]});
  await call('desk_select',{ids:['a','b','c']});
  await page.locator('#tab-alignment').click();
  assert.equal(await page.locator('#alignment-controls').isVisible(),true);
  const b=await point(page,350,100);await page.mouse.click(b.x,b.y);
  assert.deepEqual((await call('desk_selection')).ids,['a','b','c']);
  assert.equal(await page.locator('[data-alignment-reference="b"]').count(),1);
  assert.equal(await page.locator('[data-alignment-reference]').evaluate(el=>getComputedStyle(el).animationName),'alignment-march');
  const offsets=await page.locator('[data-alignment-reference]').evaluate(async el=>{const before=getComputedStyle(el).strokeDashoffset;await new Promise(r=>setTimeout(r,180));return[before,getComputedStyle(el).strokeDashoffset];});
  assert.notEqual(offsets[0],offsets[1]);
  const rev=(await call('desk_summary')).revision;
  await page.locator('#alignment-left').click();
  assert.equal((await call('desk_get',{id:'a'})).x,300);assert.equal((await call('desk_get',{id:'b'})).x,300);assert.equal((await call('desk_get',{id:'c'})).x,300);
  assert.equal((await call('desk_summary')).revision,rev+1);
  await call('desk_undo');assert.equal((await call('desk_get',{id:'a'})).x,40);
  await page.locator('#tab-properties').click();assert.equal(await page.locator('[data-alignment-reference]').count(),0);
  await page.locator('#tab-alignment').click();assert.equal(await page.locator('[data-alignment-reference="b"]').count(),1);
  await page.locator('#sidebar-toggle').click();assert.equal(await page.locator('[data-alignment-reference]').count(),0);
  await page.locator('#sidebar-toggle').click();
  await call('desk_select',{ids:['a','c']});assert.equal(await page.locator('[data-alignment-reference]').count(),0);
  await page.locator('#alignment-top').focus();await page.keyboard.press('Space');assert.equal((await call('desk_get',{id:'c'})).y,100);
  await call('desk_undo');
  await call('desk_select',{ids:['a','b','c']});await page.locator('#alignment-size').click();
  assert.equal((await call('desk_get',{id:'a'})).width,200);assert.equal((await call('desk_get',{id:'a'})).height,160);
  assert.equal((await call('desk_get',{id:'a'})).x,40);
  await page.screenshot({path:'/tmp/tabletop-b-alignment-panel.png'});
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('reference click does not replace drag or modifier selection; opening before selection also works', {timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('align-reference-input');
 try{
  await page.locator('#tab-alignment').click();
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'rect',x:100,y:100,width:160,height:120}},{kind:'add',object:{id:'b',type:'rect',x:450,y:100,width:160,height:120}}]});
  await call('desk_select',{ids:['a','b']});
  const a=await point(page,150,150);await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(a.x+48,a.y+48,{steps:5});await page.mouse.up();
  assert.equal(await page.locator('[data-alignment-reference]').count(),0);assert.notEqual((await call('desk_get',{id:'a'})).x,100);
  await call('desk_undo');
  await page.keyboard.down('Shift');await page.mouse.click(a.x,a.y);await page.keyboard.up('Shift');
  assert.deepEqual((await call('desk_selection')).ids,['b']);assert.equal(await page.locator('[data-alignment-reference]').count(),0);
  await page.mouse.click(a.x,a.y);assert.deepEqual((await call('desk_selection')).ids,['a']);assert.equal(await page.locator('[data-alignment-reference]').count(),0);
  await page.mouse.click(a.x,a.y);assert.equal(await page.locator('[data-alignment-reference="a"]').count(),1);
  await page.locator('#alignment-reset').click();assert.equal(await page.locator('[data-alignment-reference]').count(),0);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('mixed size actions skip zero-axis lines, text fitting is individual, and unsupported actions report concise errors', {timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('align-mixed-fit');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'a',type:'text',x:20,y:20,width:200,height:600,text:'Short'}},
   {kind:'add',object:{id:'b',type:'text',x:300,y:100,width:200,height:600,text:'Long\n\nOne\n\nTwo\n\nThree'}},
   {kind:'add',object:{id:'line',type:'line',x:40,y:800,x2:200,y2:800}},
  ]});
  await call('desk_select',{ids:['a','b','line']});await page.locator('#tab-alignment').click();
  await page.locator('#alignment-height').click();assert.match(await page.locator('#message').textContent()??'',/一部/);assert.equal((await call('desk_get',{id:'line'})).y2,800);
  const rev=(await call('desk_summary')).revision;await page.locator('#alignment-fit').click();
  assert.ok((await call('desk_get',{id:'a'})).height<(await call('desk_get',{id:'b'})).height);
  assert.equal((await call('desk_summary')).revision,rev+1);
  await call('desk_undo');assert.equal((await call('desk_get',{id:'a'})).height,600);assert.equal((await call('desk_get',{id:'b'})).height,600);
  await call('desk_select',{ids:['line']});await page.locator('#alignment-left').click();assert.equal(await page.locator('#message').textContent(),'整列できませんでした');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('alignment panel labels work in English and fit a narrow viewport', {timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('align-english',undefined,undefined,'en-US');
 try{
  await page.locator('#tab-alignment').click();assert.equal(await page.locator('#alignment-controls h2').textContent(),'Align and size');
  await page.setViewportSize({width:390,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#alignment-left').click();assert.equal(await page.locator('#message').textContent(),'Could not align objects');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('a reference click with small pointer jitter leaves both model and rendered cards in place',{timeout:30_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('align-jitter');
 try{
  await call('desk_execute',{operations:[{kind:'grid_update',patch:{enabled:false}},{kind:'add',object:{id:'a',type:'rect',x:100,y:100,width:160,height:120}},{kind:'add',object:{id:'b',type:'rect',x:400,y:100,width:160,height:120}}]});
  await call('desk_select',{ids:['a','b']});await page.locator('#tab-alignment').click();
  const before=await call('desk_state'),card=page.locator('[data-id="a"]'),bounds=await card.boundingBox(),p=await point(page,150,150);
  await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+3,p.y+1,{steps:2});await page.mouse.up();
  assert.equal(await page.locator('[data-alignment-reference="a"]').count(),1);
  assert.deepEqual(await call('desk_state'),before);assert.deepEqual(await card.boundingBox(),bounds);assert.deepEqual(errors,[]);
 }finally{await close();}
});
