import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Desk, dispatch, objectSchema } from '../src/model';
import { fittedCamera } from '../src/focus-camera';
import { bounds } from '../src/geometry';
import { labelVisualBounds } from '../src/label-description';
import {connectorViewEndpoints} from '../src/connector-view';
import {anchorPoint} from '../src/geometry';
import {pinScreenObject} from '../src/pin-series';

test('fit camera frames negative positions, multiple objects and reversed/degenerate connectors without mutations', () => {
  const objects = [
    objectSchema.parse({ id: 'a', type: 'rect', x: -1000, y: -600, width: 600, height: 400 }),
    objectSchema.parse({ id: 'b', type: 'arrow', x: 1200, y: 700, x2: -400, y2: -200 }),
  ];
  const before = structuredClone(objects);
  const camera = fittedCamera(objects, 1000, 700)!;
  for (const object of objects) {
    const box = bounds(object);
    assert.ok(box.x * camera.zoom + camera.x >= 49.99);
    assert.ok((box.x + box.width) * camera.zoom + camera.x <= 950.01);
    assert.ok(box.y * camera.zoom + camera.y >= 49.99);
    assert.ok((box.y + box.height) * camera.zoom + camera.y <= 620.01);
  }
  assert.deepEqual(objects, before);
  for (const [x2, y2] of [[0, 0], [0, 100], [100, 0]]) {
    const line = objectSchema.parse({ id: 'line', type: 'line', x: 0, y: 0, x2, y2 });
    const fitted = fittedCamera([line], 800, 600)!;
    assert.ok(Object.values(fitted).every(Number.isFinite));
    assert.equal(fitted.zoom, 2);
  }
  assert.equal(fittedCamera([], 800, 600), null);
  assert.equal(fittedCamera(objects, 0, 600), null);
  const small = fittedCamera(objects, 40, 40)!;
  assert.ok(Object.values(small).every(Number.isFinite));
  assert.equal(small.zoom, 0.01);
});

test('fit includes only visible pin descriptions and caps magnification', () => {
  const pin = objectSchema.parse({ id: 'pin', type: 'label', seriesId: 'series-1', number: 1, width: 36, height: 48, description: 'A very long pin description '.repeat(8) });
  const visible = fittedCamera([pin], 800, 600, true)!;
  const hidden = fittedCamera([pin], 800, 600, false)!;
  const box = labelVisualBounds(pin, true);
  assert.ok(visible.zoom < hidden.zoom);
  assert.equal(hidden.zoom, 2);
  assert.ok((box.x + box.width) * visible.zoom + visible.x <= 750.01);
});

test('AI fit target resolution uses only green pointing, with no revision/history/selection change', () => {
  const desk = new Desk();
  desk.execute({ operations: ['human', 'ai'].map(id => ({ kind: 'add', object: objectSchema.parse({ id, type: 'rect' }) })) });
  desk.select(['human']); desk.point(['ai']);
  const before = dispatch(desk, { method: 'state' });
  const target = dispatch(desk, { method: 'fit' }) as { ids: string[] };
  assert.deepEqual(target.ids, ['ai']);
  target.ids.length = 0;
  assert.deepEqual(dispatch(desk, { method: 'state' }), before);
  desk.point([]);
  assert.deepEqual(dispatch(desk, { method: 'fit' }), { ids: [] });
});

test('width fit ignores tall card height, centers horizontally and starts at its top without mutation',()=>{
 const card=objectSchema.parse({id:'long',type:'text',x:-500,y:2000,width:600,height:10000,text:'Long card'});
 const before=structuredClone(card),size={width:1000,height:700};
 const full=fittedCamera([card],size.width,size.height)!;
 const width=fittedCamera([card],size.width,size.height,true,'width')!;
 assert.equal(width.zoom,1.5);assert.ok(width.zoom>full.zoom);
 assert.equal(card.x*width.zoom+width.x,50);assert.equal(card.y*width.zoom+width.y,50);
 assert.deepEqual(card,before);
 const tiny=objectSchema.parse({...card,width:1,height:1});
 assert.equal(fittedCamera([tiny],1000,700,true,'width')!.zoom,8);
 const pin=objectSchema.parse({id:'p',type:'label',seriesId:'series-1',number:1,description:'Wide pin'});
 const p=fittedCamera([pin],1000,700,true,'width')!,box=labelVisualBounds(pin,true,p.zoom);
 assert.ok(box.width*p.zoom<=900.001);assert.ok(Object.values(p).every(Number.isFinite));
});

test('width fit uses displayed pin-bound line endpoints and callout tips at the final zoom',()=>{
 const desk=new Desk();
 desk.execute({operations:[
  {kind:'series_update',id:'series-1',patch:{width:40,height:40}},
  {kind:'label_add',id:'pin',seriesId:'series-1',x:100,y:100},
  {kind:'add',object:{id:'line',type:'line',x:120,y:120,x2:220,y2:400,startBinding:{objectId:'pin',anchor:'center'}}},
  {kind:'add',object:{id:'card',type:'text',x:200,y:400,width:100,height:300,text:'Callout',callout:{x:120,y:120,binding:{objectId:'pin',anchor:'center'}}}},
 ]});
 const scene=desk.snapshot(),before=structuredClone(scene),pin=desk.get('pin');
 for(const id of ['line','card']){
  const o=desk.get(id),view=fittedCamera([o],1000,700,true,'width',scene)!;
  const tip=anchorPoint(pinScreenObject(pin,view.zoom),'center');
  const points=id==='line'?connectorViewEndpoints(o,scene,view.zoom):null;
  const box=points?{x:Math.min(points.start.x,points.end.x),y:Math.min(points.start.y,points.end.y),width:Math.abs(points.end.x-points.start.x)}:{x:Math.min(o.x,tip.x),y:Math.min(o.y,tip.y),width:Math.max(o.x+o.width,tip.x)-Math.min(o.x,tip.x)};
  assert.ok(Math.abs(box.y*view.zoom+view.y-50)<.001);
  assert.ok(box.width*view.zoom<=900.001);
  assert.ok(Math.abs((box.x+box.width/2)*view.zoom+view.x-500)<.001);
 }
 assert.deepEqual(desk.snapshot(),before);
});
