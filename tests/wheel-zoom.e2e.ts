import test from 'node:test';
import assert from 'node:assert/strict';
import {openTestDesk} from './desk-browser';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-5,`${a} vs ${b}`);
test('wheel zoom chases accumulated inputs around the pointer and stops on a new gesture',{timeout:60000},async()=>{
 const {page,call,close,errors}=await openTestDesk('wheel-zoom');
 try{
  await call('desk_camera_move',{center:{x:0,y:0},zoom:.06,durationMs:0});
  const box=(await page.locator('#canvas').boundingBox())!;
  const point={x:200,y:180};await page.mouse.move(box.x+point.x,box.y+point.y);
  const before=await call('desk_camera_get'),world={x:before.visibleBounds.x+point.x/before.zoom,y:before.visibleBounds.y+point.y/before.zoom};
  await page.evaluate(()=>{(window as any).__wheelFrames=[];new MutationObserver(()=>{(window as any).__wheelFrames.push(document.querySelector('#viewport')!.getAttribute('transform'));}).observe(document.querySelector('#viewport')!,{attributes:true,attributeFilter:['transform']});});
  await page.evaluate(({x,y})=>{for(let i=0;i<3;i++)document.querySelector('#canvas')!.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:x,clientY:y,deltaY:-120}));},{x:box.x+point.x,y:box.y+point.y});
  const target=.06*1.12**3;
  await page.waitForFunction(z=>Math.abs(Number(document.querySelector('#viewport')!.getAttribute('transform')!.match(/scale\(([^)]+)\)/)![1])-z)<1e-12,target);
  const view=await call('desk_camera_get');near(view.zoom,target);near(view.visibleBounds.x+point.x/view.zoom,world.x);near(view.visibleBounds.y+point.y/view.zoom,world.y);
  assert.ok(new Set(await page.evaluate(()=>(window as any).__wheelFrames)).size>3);
  assert.equal(await page.locator('#zoom-reset .tool-icon').textContent(),'8.4%');
  // Stopping while still chasing must not snap to or replay the pending target.
  await page.mouse.wheel(0,-700);
  await page.waitForFunction(z=>(document.querySelector('#viewport') as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix.a>z,target);
  await page.mouse.down({button:'middle'});await page.mouse.up({button:'middle'});
  const stopped=await call('desk_camera_get');await page.waitForTimeout(450);assert.deepEqual(await call('desk_camera_get'),stopped);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

for(const locale of ['ja-JP','en-US'])test(`one percent, fit, capture and fixed-width captions (${locale})`,{timeout:60000},async()=>{
 const {page,call,close,errors}=await openTestDesk('wheel-zoom-limits',undefined,undefined,locale);
 try{
  await page.emulateMedia({reducedMotion:'reduce'});
  const widths:number[]=[];
  for(const z of [.01,.06,.063,.1,.99,1,1.11,8]){
   await call('desk_camera_move',{zoom:z,durationMs:0});widths.push((await page.locator('#zoom-reset').boundingBox())!.width);
   assert.equal(widths.at(-1),52);assert.ok(await page.locator('#zoom-reset').evaluate(el=>el.scrollWidth<=el.clientWidth));
   if(z===.01)assert.equal(await page.locator('#zoom-reset .tool-icon').textContent(),'1.0%');
  }
  assert.equal(new Set(widths).size,1);
  await call('desk_camera_move',{zoom:.01,durationMs:0});
  const box=(await page.locator('#canvas').boundingBox())!;await page.mouse.move(box.x+100,box.y+100);
  await page.mouse.wheel(0,120);assert.equal((await call('desk_camera_get')).zoom,.01);
  await page.mouse.wheel(0,-120);near((await call('desk_camera_get')).zoom,.01*1.12);
  const pixelRatio=await page.evaluate(()=>devicePixelRatio);
  await page.keyboard.down('Shift');await page.mouse.wheel(0,-120);
  near((await call('desk_camera_get')).zoom,.01*1.12*1.06);
  await page.mouse.wheel(0,120);await page.keyboard.up('Shift');
  near((await call('desk_camera_get')).zoom,.01*1.12);
  assert.equal(await page.evaluate(()=>devicePixelRatio),pixelRatio);
  await page.waitForTimeout(450);
  await call('desk_execute',{operations:[{kind:'add',object:{id:'left',type:'rect',x:0,y:0,width:100,height:100}},{kind:'add',object:{id:'right',type:'rect',x:60000,y:0,width:100,height:100}}]});
  await call('desk_select',{ids:['left','right']});const revision=(await call('desk_summary')).revision;
  await page.locator('#fit').click();let view=await call('desk_camera_get');assert.ok(view.zoom>=.01&&view.zoom<.05);
  await page.locator('#camera-capture').click();await page.locator('#capture-camera').waitFor({state:'visible'});view=await call('desk_camera_get');assert.ok(view.zoom>=.01&&view.zoom<.05);await page.keyboard.press('Escape');
  assert.equal((await call('desk_summary')).revision,revision);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('zoom buttons animate, accumulate clicks and keyboard activation, and reset exactly',{timeout:60000},async()=>{
 const {page,call,close,errors}=await openTestDesk('zoom-button-animation');
 const waitZoom=(z:number)=>page.waitForFunction(z=>Math.abs(Number(document.querySelector('#viewport')!.getAttribute('transform')!.match(/scale\(([^)]+)\)/)![1])-z)<1e-12,z);
 try{
  await call('desk_camera_move',{center:{x:400,y:300},zoom:1,durationMs:0});
  const before=await call('desk_camera_get'),state=await call('desk_state');
  await page.evaluate(()=>{(window as any).__buttonFrames=[];new MutationObserver(()=>{(window as any).__buttonFrames.push(document.querySelector('#viewport')!.getAttribute('transform'));}).observe(document.querySelector('#viewport')!,{attributes:true,attributeFilter:['transform']});for(let i=0;i<3;i++)(document.querySelector('#zoom-in') as HTMLButtonElement).click();});
  await waitZoom(1.25**3);const enlarged=await call('desk_camera_get');near(enlarged.zoom,1.25**3);near(enlarged.center.x,before.center.x);near(enlarged.center.y,before.center.y);
  assert.ok(new Set(await page.evaluate(()=>(window as any).__buttonFrames)).size>3);
  await page.locator('#zoom-out').click();await waitZoom(1.25**2);
  // Reset during an unfinished button animation must land at 100%, not scale a stale target.
  await page.evaluate(()=>{(document.querySelector('#zoom-in') as HTMLButtonElement).click();(document.querySelector('#zoom-reset') as HTMLButtonElement).click();});await waitZoom(1);
  await page.locator('#zoom-in').focus();await page.keyboard.press('Enter');await page.keyboard.press('Enter');await page.keyboard.press('Enter');await waitZoom(1.25**3);
  await page.locator('#zoom-reset').click();await waitZoom(1);
  await page.locator('#zoom-in').click();await page.waitForFunction(()=>(document.querySelector('#viewport') as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix.a>1);
  const box=(await page.locator('#canvas').boundingBox())!;await page.mouse.click(box.x+100,box.y+100);const stopped=await call('desk_camera_get');await page.waitForTimeout(300);assert.deepEqual(await call('desk_camera_get'),stopped);
  assert.deepEqual(await call('desk_state'),state);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('Space activates each focused zoom button', {timeout:25_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('zoom-space');
 try{
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const [id,zoom] of [['zoom-in',1.25],['zoom-reset',1],['zoom-out',.8]] as const){
   await page.locator('#'+id).focus();
   await page.keyboard.press('Space');
   near((await call('desk_camera_get')).zoom,zoom);
  }
  assert.deepEqual(errors,[]);
 }finally{await close();}
});
