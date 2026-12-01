import test from 'node:test';
import assert from 'node:assert/strict';
import {openTestDesk} from './desk-browser';
const clipboard=`window.__capture=null;window.__captureFail=false;Object.defineProperty(navigator,'clipboard',{value:{write:async items=>{if(window.__captureFail)throw new Error('Permission denied');const blob=await items[0].getType('image/png');const image=await createImageBitmap(blob);const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);window.__capture={width:image.width,height:image.height,center:Array.from(ctx.getImageData(Math.floor(image.width/2),Math.floor(image.height/2),1,1).data)};}}});`;
test('camera uses adjustable selection crop, PNG and remembered transient range without scene edits',{timeout:60000},async()=>{
 const {page,call,close,errors}=await openTestDesk('capture-camera',clipboard);
 try{
  await page.locator('#camera-capture').click();
  assert.equal(await page.locator('#capture-copy').isDisabled(),true);
  const surface=await page.locator('#capture-surface').boundingBox();assert.ok(surface);
  await page.mouse.move(surface.x+100,surface.y+100);await page.mouse.down();await page.mouse.move(surface.x+400,surface.y+300);await page.mouse.up();
  assert.equal(await page.locator('#capture-copy').isEnabled(),true);
  await page.keyboard.press('Escape');
  await call('desk_execute',{operations:[{kind:'add',object:{id:'red',type:'rect',x:0,y:0,width:400,height:300,fill:'#ff0000',fillOpacity:1,stroke:'transparent'}}]});
  await call('desk_select',{ids:['red']});await call('desk_camera_move',{center:{x:200,y:150},zoom:.5,durationMs:0});
  const before=await call('desk_summary');
  await page.locator('#camera-capture').click();await page.locator('#capture-copy').click();
  await page.waitForFunction(()=>!!(window as any).__capture);
  assert.deepEqual(await page.evaluate(()=>(window as any).__capture),{width:400,height:300,center:[255,0,0,255]});
  assert.equal((await call('desk_summary')).revision,before.revision);
  const fitted=await call('desk_camera_get');assert.ok(fitted.zoom>.5);
  assert.deepEqual((await call('desk_selection')).ids,['red']);
  await call('desk_select',{ids:[]});await page.locator('#camera-capture').click();
  assert.ok(Math.abs(Number(await page.locator('#capture-frame').getAttribute('width'))-400*fitted.zoom)<.01);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#capture-camera').isVisible(),false);
  await page.locator('#camera-capture').click();
  const handle=await page.locator('[data-corner=se]').boundingBox();assert.ok(handle);
  await page.mouse.move(handle.x+6,handle.y+6);await page.mouse.down();await page.mouse.move(handle.x+56,handle.y+56);await page.mouse.up();
  await page.evaluate(()=>{(window as any).__captureFail=true;});await page.locator('#capture-copy').click();
  await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.includes('画像コピーに失敗'));
  assert.equal(await page.locator('#capture-camera').isVisible(),true);
  await page.evaluate(()=>{(window as any).__captureFail=false;(window as any).__capture=null;});await page.locator('#capture-copy').click();
  await page.waitForFunction(()=>!!(window as any).__capture);
  const resizedWidth=await page.evaluate(()=>(window as any).__capture.width);assert.ok(Math.abs(resizedWidth-(400+50/fitted.zoom))<=2);
  assert.equal((await call('desk_summary')).revision,before.revision);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('camera smoothly fits selection before opening, cancels without late opening and supports reduced motion',{timeout:60000},async()=>{
 const {page,call,close,errors}=await openTestDesk('capture-camera-fit');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'far',type:'rect',x:5000,y:4000,width:120,height:80}},{kind:'add',object:{id:'other',type:'rect',x:5500,y:4200,width:120,height:80}}]});
  await call('desk_select',{ids:['far']});
  const before=await call('desk_summary');
  await page.evaluate(()=>{
   (window as any).__fitFrames=[];
   const observer=new MutationObserver(()=>{(window as any).__fitFrames.push({transform:document.querySelector('#viewport')!.getAttribute('transform'),open:!(document.querySelector('#capture-camera') as HTMLElement).hidden});});
   observer.observe(document.querySelector('#viewport')!,{attributes:true,attributeFilter:['transform']});
  });
  await page.locator('#camera-capture').click();await page.locator('#capture-camera').waitFor({state:'visible'});
  const frames=await page.evaluate(()=>(window as any).__fitFrames);
  assert.ok(new Set(frames.map((f:any)=>f.transform)).size>3);assert.ok(frames.slice(0,-1).every((f:any)=>!f.open));
  let view=await call('desk_camera_get');assert.equal(view.zoom,2);assert.ok(Math.abs(view.center.x-5060)<.001);
  assert.equal(await page.locator('#capture-frame').getAttribute('width'),'240');
  await page.keyboard.press('Escape');
  // Even a fully visible small selection is enlarged again.
  await call('desk_camera_move',{center:{x:5060,y:4040},zoom:.5,durationMs:0});
  await page.locator('#camera-capture').click();await page.locator('#capture-camera').waitFor({state:'visible'});
  assert.equal((await call('desk_camera_get')).zoom,2);await page.keyboard.press('Escape');
  // Abort a long flight; no delayed dialog and no replay after it settles.
  await call('desk_camera_move',{center:{x:0,y:0},zoom:1,durationMs:0});
  await page.locator('#camera-capture').click();
  await page.waitForFunction(()=>{const m=(document.querySelector('#viewport') as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix;return Math.abs(m.e)>1000;});
  await page.keyboard.press('Escape');const stopped=await call('desk_camera_get');
  await page.waitForTimeout(1100);assert.equal(await page.locator('#capture-camera').isVisible(),false);assert.deepEqual(await call('desk_camera_get'),stopped);
  // A reduced-motion preference uses the final view immediately, including a multi-selection.
  await page.emulateMedia({reducedMotion:'reduce'});await call('desk_select',{ids:['far','other']});
  await page.locator('#camera-capture').click();await page.locator('#capture-camera').waitFor({state:'visible'});
  view=await call('desk_camera_get');assert.ok(Math.abs(view.center.x-5310)<.001);
  const frame=await page.locator('#capture-frame').boundingBox(),surface=await page.locator('#capture-surface').boundingBox();assert.ok(frame&&surface);assert.ok(frame.width<=surface.width-60&&frame.height<=surface.height-100);
  await page.keyboard.press('Escape');assert.equal((await call('desk_summary')).revision,before.revision);assert.deepEqual((await call('desk_selection')).ids,['far','other']);assert.deepEqual(errors,[]);
 }finally{await close();}
});
