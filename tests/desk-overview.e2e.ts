import assert from 'node:assert/strict';
import {test} from 'node:test';
import {openTestDesk} from './desk-browser';

test('low-zoom footer warns about islands; two-rectangle overview opens without camera edits', {timeout:30_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('desk-overview');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'near',type:'text',x:0,y:0,width:100,height:100}},
   {kind:'add',object:{id:'island',type:'text',x:60000,y:60000,width:300,height:300}},
  ]});
  await call('desk_camera_move',{center:{x:0,y:0},zoom:.05,durationMs:0});
  const indicator=page.locator('#offscreen-indicator');await indicator.waitFor({state:'visible'});
  assert.equal(await indicator.textContent(),'画面外：→ ↓');
  const before=await call('desk_camera_get'),revision=(await call('desk_summary')).revision;
  await page.locator('#overview-toggle').click();await page.locator('#overview-panel').waitFor({state:'visible'});
  assert.equal(await page.locator('#overview-map rect').count(),2);
  const all=await page.locator('[data-overview-all]').getAttribute('x'),view=await page.locator('[data-overview-view]').getAttribute('x');assert.notEqual(all,view);
  const fills=await page.locator('#overview-map rect').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fill));assert.notEqual(fills[0],fills[1]);
  assert.deepEqual(await call('desk_camera_get'),before);assert.equal((await call('desk_summary')).revision,revision);
  const box=await page.locator('#overview-map').boundingBox();assert.ok(box);
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+20,box.y+box.height/2+10,{steps:6});await page.mouse.up();
  const moved=await call('desk_camera_get');assert.notDeepEqual(moved.center,before.center,'Map drag pans the camera');assert.equal(moved.zoom,before.zoom);assert.equal((await call('desk_summary')).revision,revision);
  await call('desk_camera_move',{center:before.center,zoom:before.zoom,durationMs:0});
  await page.screenshot({path:'/tmp/tabletop-desk-overview.png'});
  // No fully offscreen object remains, but one card extends beyond right/bottom.
  const visible=(await call('desk_camera_get')).visibleBounds;
  await call('desk_execute',{operations:[{kind:'update',id:'island',patch:{x:visible.x+visible.width-150,y:visible.y+visible.height-150}}]});
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  assert.equal(await indicator.textContent(),'画面外：→ ↓');
  await call('desk_camera_move',{center:{x:0,y:0},zoom:.1,durationMs:0});
  await indicator.waitFor({state:'hidden'});
  await page.locator('#overview-toggle').press('Space');await page.locator('#overview-panel').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>localStorage.getItem('tabletop.overview.open')),'false');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('a map drag between the zoom and overview frames starts at the current camera', {timeout:30_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('map-camera-sync');
 try{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#overview-toggle').click();
  const map=page.locator('#overview-map');
  await map.waitFor({state:'visible'});
  const box=(await map.boundingBox())!;
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);
  // Deliver the last off-center zoom just before pointer capture. The map
  // has not painted its next frame yet, but the camera already moved.
  await map.evaluate(node=>node.addEventListener('pointerdown',()=>{
    const canvas=document.querySelector('#canvas')!,r=canvas.getBoundingClientRect();
    canvas.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-600,clientX:r.right-20,clientY:r.bottom-20}));
  },{once:true,capture:true}));
  await page.mouse.down();
  const before=await call('desk_camera_get');
  assert.ok(before.zoom>1);
  await page.mouse.move(x+3,y);await page.mouse.up();
  const after=await call('desk_camera_get');
  assert.equal(after.zoom,before.zoom);
  assert.ok(after.center.x>before.center.x);
  assert.ok(Math.abs(after.center.y-before.center.y)<.001,'horizontal drag must not jump vertically');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});
