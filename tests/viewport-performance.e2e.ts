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

test('animated zoom keeps lines, callouts and their selection handles bound to a fixed-size pin', {timeout: 30000}, async () => {
  const { page, call, close, errors } = await openTestDesk('viewport-anchors');
  try {
    const binding = {objectId: 'pin', anchor: 'center'};
    await call('desk_execute', {operations: [
      {kind: 'label_add', id: 'pin', seriesId: 'series-1', x: 560, y: 185},
      {kind: 'add', object: {id: 'edge', type: 'line', x: 30, y: 40, endBinding: binding}},
      {kind: 'add', object: {id: 'note', type: 'text', x: 100, y: 150, width: 240, height: 120,
        text: '注釈', callout: {style: 'leader', x: 578, y: 209, binding}}},
    ]});
    await call('desk_camera_move', {center: {x: 340, y: 200}, zoom: 1, durationMs: 0});
    await call('desk_select', {ids: ['note']});
    const state = await call('desk_state');
    for (const [button, caption] of [['#zoom-in', '125%'], ['#zoom-out', '100%']]) {
      await page.locator(button).click();
      await page.waitForFunction(value => document.querySelector('#zoom-reset .tool-icon')?.textContent === value, caption);
      const errorsPx = await page.evaluate(() => {
        const pin = document.querySelector('[data-id="pin"] .pin-frame')!.getBoundingClientRect();
        const line = document.querySelector<SVGLineElement>('[data-id="edge"] .connector-hit')!;
        const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(line.getScreenCTM()!);
        const ends = ['.callout-leader-dot', '[data-callout-tip="note"]'].map(selector => {
          const dot = document.querySelector<SVGCircleElement>(selector)!;
          return new DOMPoint(dot.cx.baseVal.value, dot.cy.baseVal.value).matrixTransform(dot.getScreenCTM()!);
        });
        return [end, ...ends].map(p => Math.hypot(p.x - pin.x - pin.width / 2, p.y - pin.y - pin.height / 2));
      });
      assert.ok(errorsPx.every(px => px < .02), JSON.stringify(errorsPx));
    }
    assert.deepEqual(await call('desk_state'), state);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('zoom keeps Markdown ranges and scalable decorations while updating fixed badges, QR margins and handles', {timeout: 30000}, async () => {
  const { page, call, close, errors } = await openTestDesk('viewport-zoom');
  try {
    await page.emulateMedia({reducedMotion: 'reduce'});
    const badges = {reactions: ['✔'], reactionSize: 40, stickers: {diameter: 28, items: [{color: '#ef4444'}]}};
    await call('desk_execute', {operations: [
      {kind: 'add', object: {id: 'body', type: 'text', width: 320, height: 180, text: '本文です', ...badges}},
      {kind: 'add', object: {id: 'qr', type: 'qrcode', qrText: 'Zoom', x: 340, width: 320, height: 320,
        ...badges, reactionFixed: true, stickers: {...badges.stickers, fixed: true}}},
    ]});
    await call('desk_camera_move', {center: {x: 300, y: 160}, zoom: 1, durationMs: 0});
    await call('desk_select', {ids: ['qr']});
    const revision = (await call('desk_summary')).revision;
    const scalable = await page.evaluateHandle(() => [...document.querySelectorAll(
      '[data-reactions="body"], [data-stickers="body"], [data-id="body"] .markdown-text',
    )]);
    const width = async (selector: string) => page.locator(selector).first().evaluate(el => el.getBoundingClientRect().width);
    const inset = () => page.locator('[data-id="qr"] .qr-image').evaluate(img => Number(img.getAttribute('y')));
    const margin = await inset();
    await page.locator('#zoom-in').click();
    assert.equal((await call('desk_camera_get')).zoom, 1.25);
    assert.ok(await scalable.evaluate(nodes => nodes.length === 3 && nodes.every(n => n.isConnected)));
    assert.ok(Math.abs(await width('[data-reactions="body"] rect') - 50) < .01);
    assert.ok(Math.abs(await width('[data-reactions="qr"] rect') - 40) < .01);
    assert.ok(Math.abs(await width('[data-resize="qr"]') - 10) < .01);
    assert.equal(await page.locator('[data-stickers="qr"] svg').getAttribute('width'), String(28 / 1.25));
    assert.ok(Math.abs((await inset()) - margin + 28 - 28 / 1.25) < .001);
    const {contentToken} = await call('desk_text_selection_read', {id: 'body'});
    await call('desk_text_select', {id: 'body', action: 'range', start: 0, end: 2, contentToken});
    const canvas = (await page.locator('#canvas').boundingBox())!;
    await page.mouse.move(canvas.x + 100, canvas.y + 100);
    await page.mouse.wheel(0, 50);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -120);
    await page.keyboard.up('Control');
    await page.waitForFunction(() => document.querySelector('#zoom-reset .tool-icon')?.textContent === '140%');
    assert.equal(await page.evaluate(() => getSelection()?.toString()), '本文');
    assert.equal((await call('desk_summary')).revision, revision);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
