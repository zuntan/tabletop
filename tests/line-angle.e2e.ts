import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openTestDesk} from './desk-browser';
import type {Page} from 'playwright';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<.05,`${a} != ${b}`);
async function screen(page:Page,x:number,y:number){return page.locator('#viewport').evaluate((v,p)=>{
 const q=new DOMPoint(p.x,p.y).matrixTransform((v as unknown as SVGGraphicsElement).getScreenCTM()!);return{x:q.x,y:q.y};
},{x,y});}
async function handlePoint(page:Page,id:string,side='end'){
 return page.locator(`[data-connector="${id}"][data-endpoint="${side}"]`).evaluate(el=>({x:Number(el.getAttribute('cx')),y:Number(el.getAttribute('cy'))}));
}
async function previewEnd(page:Page){return page.locator('[data-line-input-preview] polyline').evaluate(el=>{
 const points=(el as SVGPolylineElement).points,p=points.getItem(points.numberOfItems-1);return{x:p.x,y:p.y};
});}

test('endpoint preview responds to modifier changes without pointer movement and commits exact angle with grid enabled',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('line-angle-endpoint');
 try{
  await call('desk_execute',{operations:[{kind:'grid_update',patch:{enabled:true,interval:24}},
   {kind:'add',object:{id:'line',type:'line',x:103,y:107,x2:303,y2:207}}]});
  await call('desk_select',{ids:['line']});
  const before=await call('desk_get',{id:'line'}),rev=(await call('desk_summary')).revision;
  const h=await page.locator('[data-connector=line][data-endpoint=end]').boundingBox();assert.ok(h);
  const target=await screen(page,363,163);
  await page.mouse.move(h.x+h.width/2,h.y+h.height/2);await page.mouse.down();await page.mouse.move(target.x,target.y,{steps:5});
  await page.keyboard.down('Control');let p=await handlePoint(page,'line');near(p.y,107);near(p.x,363);
  await page.keyboard.down('Shift');p=await handlePoint(page,'line');near(Math.atan2(p.y-107,p.x-103)*180/Math.PI,15);
  await page.keyboard.up('Shift');near((await handlePoint(page,'line')).y,107);
  await page.keyboard.up('Control');assert.notEqual((await handlePoint(page,'line')).y,107);
  await page.keyboard.down('Control');p=await handlePoint(page,'line');await page.mouse.up();await page.keyboard.up('Control');
  const after=await call('desk_get',{id:'line'});near(after.x2,p.x);near(after.y2,p.y);
  assert.equal(after.x,103);assert.equal(after.y,107);assert.equal((await call('desk_summary')).revision,rev+1);
  await call('desk_undo');assert.deepEqual(await call('desk_get',{id:'line'}),before);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('connected-line preview switches between free, horizontal and 15 degrees; Alt keeps the angle and Undo removes one segment',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('line-angle-input');
 try{
  await call('desk_execute',{operations:[{kind:'grid_update',patch:{enabled:true,interval:24}}]});
  await page.locator('#line-input-open').click();await page.getByRole('menuitem',{name:'連続線',exact:true}).click();
  const start=await screen(page,103,107),target=await screen(page,363,163);
  await page.keyboard.down('Alt');await page.mouse.click(start.x,start.y);await page.keyboard.up('Alt');
  await page.mouse.move(target.x,target.y);await page.keyboard.down('Control');let p=await previewEnd(page);near(p.x,363);near(p.y,107);
  await page.keyboard.down('Shift');p=await previewEnd(page);near(Math.atan2(p.y-107,p.x-103)*180/Math.PI,15);
  await page.keyboard.up('Control');assert.notEqual((await previewEnd(page)).y,107);
  await page.keyboard.up('Shift');await page.keyboard.down('Control');await page.keyboard.down('Alt');p=await previewEnd(page);
  const rev=(await call('desk_summary')).revision;await page.mouse.click(target.x,target.y);
  await page.keyboard.up('Alt');await page.keyboard.up('Control');await page.keyboard.press('Escape');
  const state=await call('desk_state');assert.equal(state.objects.length,1);const line=state.objects[0];
  near(line.x,103);near(line.y,107);near(line.x2,p.x);near(line.y2,p.y);assert.equal(line.endBinding,null);
  assert.equal((await call('desk_summary')).revision,rev+1);await call('desk_undo');assert.equal((await call('desk_summary')).count,0);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('automatic loop closure cannot override the constrained angle',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('line-angle-close');
 try{
  await call('desk_execute',{operations:[{kind:'grid_update',patch:{enabled:false}}]});
  await page.locator('#line-input-open').click();await page.getByRole('menuitem',{name:'連続線',exact:true}).click();
  for(const [x,y]of [[100,100],[200,107]]){const p=await screen(page,x,y);await page.mouse.click(p.x,p.y);}
  const target=await screen(page,105,107);await page.keyboard.down('Control');await page.mouse.click(target.x,target.y);await page.keyboard.up('Control');
  assert.equal(await page.locator('#canvas').getAttribute('data-line-input'),'continuous');
  const state=await call('desk_state');assert.equal(state.objects.length,2);near(state.objects[1].y2,107);
  assert.equal(state.objects[1].endJunction,null);await page.keyboard.press('Escape');assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('angle-compatible loop closure previews its actual origin even with a nearer unrelated endpoint',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('line-angle-close-preview');
 try{
  await call('desk_execute',{operations:[{kind:'grid_update',patch:{enabled:false}},
   {kind:'add',object:{id:'nearby',type:'line',x:105,y:105,x2:-50,y2:105}}]});
  await page.locator('#line-input-open').click();await page.getByRole('menuitem',{name:'連続線',exact:true}).click();
  const first=await screen(page,100,100);await page.keyboard.down('Alt');await page.mouse.click(first.x,first.y);await page.keyboard.up('Alt');
  for(const [x,y]of [[200,100],[200,200]]){const p=await screen(page,x,y);await page.mouse.click(p.x,p.y);}
  const target=await screen(page,106,106);await page.mouse.move(target.x,target.y);await page.keyboard.down('Control');await page.keyboard.down('Shift');
  const p=await previewEnd(page);near(p.x,100);near(p.y,100);
  await page.mouse.click(target.x,target.y);await page.keyboard.up('Shift');await page.keyboard.up('Control');
  assert.equal(await page.locator('#canvas').getAttribute('data-line-input'),null);
  const state=await call('desk_state'),last=state.objects.at(-1);near(last.x2,p.x);near(last.y2,p.y);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});
