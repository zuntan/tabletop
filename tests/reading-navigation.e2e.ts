import test from 'node:test';
import assert from 'node:assert/strict';
import {openTestDesk} from './desk-browser';
import {fittedCamera} from '../src/focus-camera';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<.001,`${a} vs ${b}`);

test('animated scroll accumulates, yields to zoom, and stops on a new pointer gesture',{timeout:60000},async()=>{
 const {page,call,close,errors}=await openTestDesk('reading-motion');
 try{
  const box=(await page.locator('#canvas').boundingBox())!;
  const point={x:180,y:160};await page.mouse.move(box.x+point.x,box.y+point.y);
  await page.keyboard.down('Control');
  const target=await page.locator('#canvas').evaluate((el,p)=>{
   const view=document.querySelector('#viewport') as unknown as SVGGElement,m=view.transform.baseVal.consolidate()!.matrix;
   (window as any).__panFrames=[];new MutationObserver(()=>{(window as any).__panFrames.push(view.getAttribute('transform'));}).observe(view,{attributes:true,attributeFilter:['transform']});
   for(let i=0;i<2;i++)el.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,deltaY:120,clientX:p.x,clientY:p.y}));
   return{y:m.f-240,zoom:m.a};
  },{x:box.x+point.x,y:box.y+point.y});
  await page.waitForFunction(t=>{const m=(document.querySelector('#viewport') as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix;return Math.abs(m.f-t.y)<.001&&m.a===t.zoom;},target);
  assert.ok(new Set(await page.evaluate(()=>(window as any).__panFrames)).size>2);
  await page.mouse.wheel(0,600);
  await page.waitForFunction(y=>(document.querySelector('#viewport') as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix.f<y,target.y);
  await page.keyboard.up('Control');
  const expected=await page.locator('#canvas').evaluate((el,p)=>{
   const m=(document.querySelector('#viewport') as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix;
   const world={x:(p.x-m.e)/m.a,y:(p.y-m.f)/m.a},zoom=m.a*1.12,r=el.getBoundingClientRect();
   el.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-120,clientX:r.left+p.x,clientY:r.top+p.y}));
   return{x:p.x-world.x*zoom,y:p.y-world.y*zoom,zoom};
  },point);
  await page.waitForFunction(t=>{const m=(document.querySelector('#viewport') as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix;return Math.abs(m.e-t.x)<.001&&Math.abs(m.f-t.y)<.001&&Math.abs(m.a-t.zoom)<.001;},expected);
  await page.keyboard.down('Control');await page.mouse.wheel(0,600);
  await page.waitForFunction(y=>(document.querySelector('#viewport') as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix.f<y,expected.y);
  await page.keyboard.up('Control');await page.mouse.down({button:'middle'});await page.mouse.up({button:'middle'});
  const stopped=await call('desk_camera_get');await page.waitForTimeout(300);assert.deepEqual(await call('desk_camera_get'),stopped);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('wheel roles switch in text selection across the canvas, with Shift fine zoom and pinch preserved',{timeout:60000},async()=>{
 const {page,call,close,errors}=await openTestDesk('reading-wheel');
 const camera=()=>page.locator('#viewport').evaluate(el=>{const m=(el as unknown as SVGGElement).transform.baseVal.consolidate()!.matrix;return{x:m.e,y:m.f,zoom:m.a};});
 try{
  await page.emulateMedia({reducedMotion:'reduce'});
  await call('desk_execute',{operations:[{kind:'add',object:{id:'long',type:'text',x:0,y:0,width:700,height:3000,text:'# Read\n\nAlpha beta gamma.\n\n'+('Another paragraph.\n\n'.repeat(30)),fontSize:24}}]});
  await call('desk_camera_move',{center:{x:350,y:250},zoom:1,durationMs:0});
  const box=(await page.locator('#canvas').boundingBox())!;
  await page.mouse.move(box.x+150,box.y+150);
  const initial=await camera();
  await page.keyboard.down('Control');await page.mouse.wheel(0,120);await page.keyboard.up('Control');
  let v=await camera();near(v.zoom,initial.zoom);near(v.y,initial.y-120);
  await page.keyboard.down('Shift');await page.mouse.wheel(0,-120);await page.keyboard.up('Shift');
  near((await camera()).zoom,1.06);
  // Use the public AI selection interface, which enters the same human text mode.
  await call('desk_text_select',{action:'all',id:'long'});
  const selection=await page.evaluate(()=>getSelection()?.toString());assert.ok(selection?.includes('Alpha'));
  assert.match(await page.locator('#operation-hint').textContent()??'',/文字選択中.*ホイール：上下移動/);
  const state=await call('desk_state');
  // The pointer is deliberately outside the selected card, inside the canvas.
  await page.mouse.move(box.x+box.width-10,box.y+100);
  const before=await camera();await page.mouse.wheel(0,120);v=await camera();near(v.zoom,before.zoom);near(v.y,before.y-120);
  await page.keyboard.down('Shift');await page.mouse.wheel(0,-120);await page.keyboard.up('Shift');near((await camera()).zoom,before.zoom);
  await page.keyboard.down('Control');await page.mouse.wheel(0,-120);near((await camera()).zoom,before.zoom*1.12);
  await page.keyboard.down('Shift');await page.mouse.wheel(0,-120);await page.keyboard.up('Shift');await page.keyboard.up('Control');near((await camera()).zoom,before.zoom*1.12*1.06);
  assert.equal(await page.evaluate(()=>getSelection()?.toString()),selection);
  assert.deepEqual(await call('desk_state'),state);
  await page.keyboard.press('Escape');assert.match(await page.locator('#operation-hint').textContent()??'',/ホイール：ズーム/);
  // A pinch wheel has Ctrl in the event, without a preceding physical Ctrl key.
  const pinchBefore=await camera();
  await page.locator('#canvas').dispatchEvent('wheel',{ctrlKey:true,deltaY:-120,deltaMode:0,clientX:box.x+100,clientY:box.y+100});
  near((await camera()).zoom,pinchBefore.zoom*1.12);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

for(const locale of ['ja-JP','en-US'])test(`fit buttons keep their total width and width-fit starts a tall card at its top (${locale})`,{timeout:60000},async()=>{
 const {page,call,close,errors}=await openTestDesk('reading-fit',undefined,undefined,locale);
 try{
  await page.emulateMedia({reducedMotion:'reduce'});
  await call('desk_execute',{operations:[{kind:'add',object:{id:'tall',type:'text',x:-300,y:1500,width:600,height:7000,text:'Read this long card.'}},{kind:'add',object:{id:'other',type:'rect',x:3000,y:0,width:500,height:400}}]});
  const widths:number[]=[];
  assert.equal(await page.locator('#fit-controls > button').count(),2);
  assert.equal(await page.locator('.toolbar-view > #view-center').count(),1);
  for(const ids of [[],['tall'],['tall','other'],[]]){
   await call('desk_select',{ids});widths.push((await page.locator('#fit-controls').boundingBox())!.width);
   assert.equal(await page.locator('#fit-width').isVisible(),ids.length===1);
   assert.ok(await page.locator('#fit').evaluate(el=>el.scrollWidth<=el.clientWidth));
   if(ids.length===1){
    assert.equal(await page.locator('#fit .tool-caption').textContent(),locale==='ja-JP'?'縦横\nフィット':'Fit\nboth');
    const state=await call('desk_state'),size=await page.locator('#canvas').evaluate(el=>({width:el.clientWidth,height:el.clientHeight}));
    const expected=fittedCamera(state.objects.filter((o:{id:string})=>o.id==='tall'),size.width,size.height,true,'width')!;
    await page.locator('#fit-width').click();const view=await call('desk_camera_get');near(view.zoom,expected.zoom);
    near((-view.visibleBounds.x-300)*view.zoom,50);near((1500-view.visibleBounds.y)*view.zoom,50);
    assert.deepEqual(await call('desk_state'),state);
   }
  }
  assert.equal(new Set(widths).size,1);
  // Keep the widened controls usable at the supported narrow viewport.
  await page.setViewportSize({width:390,height:1000});await call('desk_select',{ids:['tall']});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const area=(await page.locator('main').boundingBox())!,controls=(await page.locator('.toolbar-view').boundingBox())!;
  assert.ok(controls.x>=area.x);assert.deepEqual(errors,[]);
 }finally{await close();}
});
