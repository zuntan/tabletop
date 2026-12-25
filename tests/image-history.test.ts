import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Desk, dispatch, type DeskObject} from '../src/model';
import {decodeDeskFile, encodeDeskFile} from '../src/desk-file';
import {emptyDoodle} from '../src/doodle-values';
import {publishObject} from '../src/object-properties';

const first = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGP8/x8AAwMCAHwG0LwAAAAASUVORK5CYII=';
const second = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
function example() {
  const desk = new Desk();
  desk.execute({operations: [
    {kind:'add', object:{id:'photo', type:'image', src:first, reactions:['👍']}},
    {kind:'add', object:{id:'note', type:'text', text:'before'}},
  ]});
  return desk;
}

// Inspect identity inside the model without adding a public asset or debug API.
function asset(desk:Desk, id='photo') {
  const card = desk['objects'].find(c => c.data.id === id);
  assert.ok(card?.asset);
  assert.ok(Object.isFrozen(card.asset));
  assert.equal('src' in card.data, false);
  return card.asset;
}

test('the live card, both history stacks and the change log share one immutable source', () => {
  const desk = example(), original = asset(desk);
  for (let i=0; i<10; i++) {
    desk.execute({operations:[{kind:'update', id:'note', patch:{text:String(i)}}]});
  }
  desk.commitGeometry({operations:[{kind:'update', id:'photo', patch:{x:48, width:360}}]});
  desk.execute({operations:[{kind:'reorder', id:'photo', index:1}]});
  desk.undo();
  assert.equal(asset(desk), original);
  assert.equal(desk['redoStack'].length, 1);
  for (const entry of [...desk['undoStack'], ...desk['redoStack']]) {
    for (const scene of [entry.before, entry.after]) {
      for (const card of scene) if (card.data.id === 'photo') assert.equal(card.asset, original);
    }
  }
  for (const change of desk['changes']) {
    for (const detail of change.details) if (detail.id === 'photo') {
      if (detail.before) assert.equal(detail.before.asset, original);
      if (detail.after) assert.equal(detail.after.asset, original);
    }
  }
  desk.redo();
  assert.equal(asset(desk), original);
  assert.equal(desk.get('photo').width, 360);
  assert.equal(desk.get('note').text, '9');
  assert.deepEqual(desk.snapshot().map(o => o.id), ['note','photo']);
});

test('keyboard movement keeps the entire unchanged card in history', () => {
  const desk = example();
  const [photo, note] = desk['objects'];
  desk.commitGeometry({operations:[{kind:'update', id:'note', patch:{x:24}}]});
  assert.equal(desk['objects'][0], photo);
  assert.notEqual(desk['objects'][1], note);
  desk.commitGeometry({operations:[{kind:'update', id:'photo', patch:{width:100}}]});
  assert.notEqual(desk['objects'][0], photo);
  assert.equal(asset(desk), photo.asset);
  assert.equal(desk['objects'][1], desk['undoStack'].at(-1)!.before[1]);
  desk.undo();
  assert.equal(desk['objects'][0], photo);
});

test('replacement, copy, delete, Undo and a new branch keep each image version intact', () => {
  const desk = example(), original = asset(desk);
  desk.execute({operations:[{kind:'add', object:{...desk.get('photo'), id:'copy'}}]});
  const copy = asset(desk, 'copy');
  assert.notEqual(copy, original);
  desk.execute({operations:[{kind:'update', id:'photo', patch:{src:second, width:72}}]});
  const trimmed = asset(desk);
  assert.notEqual(trimmed, original);
  assert.equal(desk.get('photo').src, second);
  assert.equal(desk.get('copy').src, first);
  desk.execute({operations:[{kind:'delete', id:'photo'}]});
  assert.throws(() => desk.get('photo'), /Unknown object/);
  desk.undo();
  assert.equal(asset(desk), trimmed);
  desk.undo();
  assert.equal(asset(desk), original);
  desk.redo();
  assert.equal(asset(desk), trimmed);
  desk.undo();
  desk.execute({operations:[{kind:'update', id:'note', patch:{text:'branch'}}]});
  assert.throws(() => desk.redo(), /Nothing to redo/);
  assert.equal(asset(desk), original);
  assert.equal(asset(desk, 'copy'), copy);
  assert.equal(desk.get('photo').src, first);
});

test('a recreated ID or replacement document starts with its own source, and failed edits are atomic', () => {
  const desk = example(), original = asset(desk), revision = desk.revision;
  desk.execute({operations:[{kind:'update', id:'photo', patch:{src:first}}]});
  assert.throws(() => desk.execute({operations:[
    {kind:'delete', id:'photo'}, {kind:'add', object:{id:'photo', type:'image', src:second}},
    {kind:'delete', id:'missing'},
  ]}), /Unknown object/);
  assert.equal(desk.revision, revision);
  assert.equal(asset(desk), original);
  desk.execute({operations:[{kind:'delete', id:'photo'}, {kind:'add', object:{id:'photo', type:'image', src:first}}]});
  const recreated = asset(desk);
  assert.notEqual(recreated, original);
  desk.replaceDocument({objects:desk.snapshot(), settings:desk.settingsSnapshot()});
  const replacement = asset(desk);
  assert.notEqual(replacement, recreated);
  desk.undo();
  assert.equal(asset(desk), recreated);
  desk.undo();
  assert.equal(asset(desk), original);
  desk.redo();
  desk.redo();
  assert.equal(asset(desk), replacement);
  assert.equal(desk.get('photo').src, first);
});

test('a generated doodle SVG uses the validated source even for a geometry-only resize', () => {
  const desk = new Desk();
  desk.execute({operations:[{kind:'add', object:{id:'draw', type:'svg', doodle:emptyDoodle()}}]});
  const before = asset(desk, 'draw'), src = desk.get('draw').src;
  desk.commitGeometry({operations:[{kind:'update', id:'draw', patch:{width:432}}]});
  assert.notEqual(asset(desk, 'draw'), before);
  assert.notEqual(desk.get('draw').src, src);
  desk.undo();
  assert.equal(asset(desk, 'draw'), before);
  assert.equal(desk.get('draw').src, src);
});

test('image metadata retains the source kind and length across replacement and Undo', () => {
  const desk = example();
  const remote = 'https://example.org/image.png';
  desk.execute({operations:[{kind:'update', id:'photo', patch:{src:remote}}]});
  const detail = desk.getChanges(1).changes[0].details[0];
  assert.deepEqual(detail.before?.asset, {source:'embedded', length:first.length});
  assert.deepEqual(detail.after?.asset, {source:remote, length:remote.length});
  assert.equal(desk.get('photo').src, remote);
  desk.undo();
  assert.equal(desk.get('photo').src, first);
  assert.deepEqual(desk.list()[0].asset, detail.before?.asset);
});

test('nested public reads are isolated from the current desk and its history', () => {
  const desk = example();
  desk.execute({operations:[{kind:'desk_rename', name:'version two'}]});
  const history = desk.getChanges(0).changes;
  history[0].targets.length = 0;
  history[1].settings!.after.name = 'changed';
  history[0].details[0].after!.reactions!.length = 0;
  for (const card of [desk.get('photo'), desk.snapshot()[0]]) {
    card.src = second;
    card.reactions!.length = 0;
  }
  desk.undo();
  desk.redo();
  assert.equal(desk.get('photo').src, first);
  assert.deepEqual(desk.get('photo').reactions, ['👍']);
  assert.equal(desk.settingsSnapshot().name, 'version two');
  const again = desk.getChanges(0).changes;
  assert.deepEqual(again[0].targets, ['photo','note']);
  assert.deepEqual(again[0].details[0].after!.reactions, ['👍']);
  assert.equal(again[1].settings!.after.name, 'version two');
});

test('model edits and public reads never structured-clone the payload or leak a private asset', async t => {
  const clone = globalThis.structuredClone;
  t.mock.method(globalThis, 'structuredClone', (value:unknown, options?:StructuredSerializeOptions) => {
    assert.equal(JSON.stringify(value)?.includes(first) ?? false, false, 'cloned the embedded image');
    return clone(value, options);
  });
  const desk = example();
  desk.execute({operations:[{kind:'update', id:'note', patch:{text:'edit'}}]});
  desk.commitGeometry({operations:[{kind:'update', id:'photo', patch:{x:12}}]});
  desk.undo();
  desk.redo();
  for (const value of [desk.list(), desk.getChanges(0), dispatch(desk, {method:'context', sinceRevision:0, limit:100})]) {
    assert.equal(JSON.stringify(value).includes(first), false);
  }
  for (const method of ['state', 'file_snapshot'] as const) {
    const result = dispatch(desk, {method}) as {objects:DeskObject[]};
    assert.equal(result.objects[0].src, first);
    assert.equal('asset' in result.objects[0], false);
  }
  const decoded = await decodeDeskFile(await encodeDeskFile(desk));
  assert.deepEqual(decoded.warnings, []);
  // The archive intentionally omits non-applicable properties such as image fill opacity.
  assert.deepEqual(decoded.objects.map(publishObject), desk.snapshot().map(publishObject));
  assert.deepEqual(decoded.settings, desk.settingsSnapshot());
});
