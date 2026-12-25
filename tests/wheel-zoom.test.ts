import test from 'node:test';
import assert from 'node:assert/strict';
import {WheelZoom,WheelPan,wheelZoomFactor,wheelPixels} from '../src/wheel-zoom';
import {zoomCaption} from '../src/camera-zoom';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
function setup(){
 let now=0,id=0,view={x:50,y:30,zoom:1};const frames=new Map<number,(time:number)=>void>();
 const zoom=new WheelZoom(()=>view,next=>{view=next;},{now:()=>now,request:cb=>{frames.set(++id,cb);return id;},cancel:key=>{frames.delete(key);}});
 return{zoom,frames,view:()=>view,tick(time:number){now=time;const pending=[...frames.values()];frames.clear();pending.forEach(cb=>cb(now));}};
}
test('wheel inputs accumulate and reverse smoothly while preserving the pointer anchor',()=>{
 const s=setup(),p={x:250,y:130},factor=wheelZoomFactor(-120,0,800);
 near(factor,1.12);near(wheelZoomFactor(-7.5,1,800),factor);near(wheelZoomFactor(-.15,2,800),factor);
 near(wheelZoomFactor(-120,0,800,true),1.06);near(wheelZoomFactor(120,0,800),1/1.12);near(wheelZoomFactor(120,0,800,true),1/1.06);
 near(wheelZoomFactor(-60,0,800)**2,1.12);near(wheelZoomFactor(-240,0,800),1.12**2);
 s.zoom.zoom(factor,p);s.zoom.zoom(factor,p);assert.equal(s.frames.size,1);assert.equal(s.view().zoom,1);
 s.tick(16);assert.ok(s.view().zoom>1&&s.view().zoom<factor*factor);near((p.x-s.view().x)/s.view().zoom,200);near((p.y-s.view().y)/s.view().zoom,100);
 s.zoom.zoom(1/factor,p);s.tick(250);near(s.view().zoom,factor);assert.equal(s.frames.size,0);
});
test('new pointer anchors preserve the current world point; stopping drops all pending movement',()=>{
 const s=setup();s.zoom.zoom(2,{x:250,y:130});s.tick(16);
 const p={x:500,y:300},before=s.view(),world={x:(p.x-before.x)/before.zoom,y:(p.y-before.y)/before.zoom};
 s.zoom.zoom(1.1,p);s.tick(32);near((p.x-s.view().x)/s.view().zoom,world.x);near((p.y-s.view().y)/s.view().zoom,world.y);
 s.zoom.stop();const stopped=s.view();s.tick(1000);assert.deepEqual(s.view(),stopped);assert.equal(s.frames.size,0);
 s.zoom.zoom(1.1,p,true);near(s.view().zoom,stopped.zoom*1.1);assert.equal(s.frames.size,0);
});
test('zoom limits and low-magnification captions are stable',()=>{
 const s=setup(),p={x:0,y:0};s.zoom.zoom(.0001,p);s.tick(300);assert.equal(s.view().zoom,.01);
 s.zoom.zoom(1e8,p,true);assert.equal(s.view().zoom,8);
 for(const [z,label]of [[.01,'1.0%'],[.06,'6.0%'],[.063,'6.3%'],[.0999,'10%'],[.1,'10%'],[1,'100%'],[8,'800%']] as const)assert.equal(zoomCaption(z),label);
});

test('vertical wheel pan accumulates in screen pixels, reverses, and cancels without changing zoom',()=>{
 let now=0,id=0,view={x:40,y:100,zoom:.05};const frames=new Map<number,(time:number)=>void>();
 const pan=new WheelPan(()=>view,v=>{view=v;},{now:()=>now,request:cb=>{frames.set(++id,cb);return id;},cancel:key=>{frames.delete(key);}});
 const tick=(time:number)=>{now=time;const pending=[...frames.values()];frames.clear();pending.forEach(cb=>cb(now));};
 assert.equal(wheelPixels(7.5,1,800),120);assert.equal(wheelPixels(.15,2,800),120);
 pan.scroll(120);pan.scroll(120);assert.equal(frames.size,1);tick(16);
 assert.ok(view.y<100&&view.y> -140);assert.equal(view.zoom,.05);assert.equal(view.x,40);
 pan.scroll(-120);tick(250);near(view.y,-20);assert.equal(frames.size,0);
 pan.scroll(120);tick(270);pan.stop();const stopped={...view};tick(1000);assert.deepEqual(view,stopped);
 pan.scroll(-60,true);near(view.y,stopped.y+60);assert.equal(frames.size,0);
 pan.scroll(NaN);assert.equal(frames.size,0);
});

test('zoom rendering hints last only for intermediate frames, including cancellation and instant zoom', () => {
  const s = setup(), anchor = {x: 120, y: 75}, changes: boolean[] = [];
  s.zoom.onMotionChange = active => changes.push(active);
  s.zoom.zoom(2, anchor, true);
  s.zoom.zoom(2, anchor);
  s.zoom.stop();
  assert.deepEqual(changes, []);
  s.zoom.zoom(1.25, anchor);
  s.tick(16);
  s.zoom.zoom(1.25, anchor);
  s.tick(32);
  assert.deepEqual(changes, [true]);
  s.tick(300);
  assert.deepEqual(changes, [true, false]);
  s.zoom.zoom(.8, anchor);
  s.tick(316);
  s.zoom.stop();
  s.zoom.stop();
  s.tick(600);
  assert.deepEqual(changes, [true, false, true, false]);
  s.zoom.zoom(2, anchor);
  s.tick(616);
  s.zoom.zoom(.5, anchor, true);
  assert.deepEqual(changes, [true, false, true, false, true, false]);
  assert.equal(s.frames.size, 0);
});
