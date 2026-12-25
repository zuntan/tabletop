import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openTestDesk } from './desk-browser';

test('wheel pan preserves the scene and selection while the grid, wallpaper and pin controls follow', {timeout: 30000}, async () => {
  const { page, call, close, errors } = await openTestDesk('viewport-pan');
  try {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await call('desk_execute', {operations: [
      {kind: 'background_update', patch: {wallpaper: 'cutting-mat', showGrid: true}},
      {kind: 'label_add', id: 'pin', seriesId: 'series-1', x: 100, y: 120},
      {kind: 'label_add', id: 'next', seriesId: 'series-1', x: 500, y: 600},
      {kind: 'add', object: {id: 'body', type: 'text', text: 'Keep me', reactions: ['👍']}},
      {kind: 'add', object: {id: 'edge', type: 'line', x: 30, y: 40, x2: 400, y2: 200}},
    ]});
    await call('desk_camera_move', {center: {x: 100, y: 120}, zoom: .75, durationMs: 0});
    await call('desk_select', {ids: ['pin']});
    const state = await call('desk_state');
    const popup = page.locator('#pin-navigation');
    const before = (await popup.boundingBox())!;
    const kept = await page.evaluateHandle(() => [...document.querySelectorAll(
      '[data-reactions="body"], [data-id="edge"] .connector-line, [data-human-selection="pin"]',
    )]);
    const canvas = (await page.locator('#canvas').boundingBox())!;
    await page.mouse.move(canvas.x + 100, canvas.y + 100);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 64);
    await page.keyboard.up('Control');
    await page.waitForFunction(y => document.querySelector('#pin-navigation')!.getBoundingClientRect().y === y - 64, before.y);
    assert.ok(await kept.evaluate(nodes => nodes.length === 3 && nodes.every(node => node.isConnected)));
    const transform = await page.locator('#viewport').getAttribute('transform');
    for (const id of ['dots', 'desk-surface-pattern']) {
      assert.equal(await page.locator('#' + id).getAttribute('patternTransform'), transform);
    }
    assert.equal((await call('desk_camera_get')).zoom, .75);
    assert.deepEqual(await call('desk_state'), state);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
