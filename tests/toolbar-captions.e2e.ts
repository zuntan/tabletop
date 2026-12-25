import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openTestDesk } from './desk-browser';

test('toolbar captions stay visible and flexible groups keep editing actions together', { timeout: 45_000 }, async () => {
  const { page, call, close, errors } = await openTestDesk('toolbar-captions');
  try {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const tools = page.locator('nav .tool-button'); assert.ok(await tools.count() >= 16);
    assert.deepEqual(await page.locator('.toolbar-parts > button, .toolbar-parts > .pin-series-tools > button, .toolbar-parts > .desktop-link-group > button').evaluateAll(elements => elements.map(element => element.getAttribute('data-add') || element.id)),
      ['selection-mode','clear-ai-pointing','rect','arrow','numbering','pin-series-menu','wayfinder-create','text','clip-create','file-create','ruler-create','image','image-trim','cutout-create','doodle-create','mermaid','wireloom','qrcode','web','link','desk-link-options']);
    for (const button of await tools.all()) {
      assert.equal(await button.locator('.tool-caption').isVisible(), true);
      assert.ok((await button.locator('.tool-caption').innerText()).length > 0);
      assert.ok(await button.getAttribute('aria-label'));
    }
    assert.equal(await page.locator('[data-add="rect"] .tool-caption').innerText(), '図形');
    assert.equal(await page.locator('[data-add="web"] .tool-caption').innerText(), 'Web資料');
    assert.deepEqual(await page.locator('nav .stationery-button > .tool-caption').allTextContents(),['ハンコ','シール','ﾘｱｸｼｮﾝ','小物']);
    for (const attr of ['title', 'aria-label']) {
      assert.equal(await page.locator('#reaction-more').getAttribute(attr), 'リアクション一覧');
    }
    for (const group of ['.line-input-tools','.pin-series-tools','.desktop-link-group','#stamp-controls','#sticker-toolbar']){
      const pair=await page.locator('nav '+group+' > button').evaluateAll(buttons=>buttons.map(button=>{
        const style=getComputedStyle(button),box=button.getBoundingClientRect();
        return {left:box.left,right:box.right,height:box.height,start:style.borderTopLeftRadius,end:style.borderTopRightRadius};
      }));
      assert.equal(pair.length,2,group);
      assert.equal(pair[0].right,pair[1].left,group);
      assert.equal(pair[0].height,pair[1].height,group);
      assert.equal(pair[0].end,'0px',group);
      assert.equal(pair[1].start,'0px',group);
      assert.notEqual(pair[0].start,'0px',group);
      assert.notEqual(pair[1].end,'0px',group);
    }
    for (const input of ['#default-width','#default-opacity','.format-current']){
      assert.equal(await page.locator(input).evaluate(el=>getComputedStyle(el.closest('label,.format-control')!).flexDirection),'row');
    }
    assert.equal(await page.locator('#numbering-settings .tool-caption').innerText(), 'ピン設定');
    for (const selector of ['#numbering', '#numbering-settings']) {
      const icon = page.locator(`${selector} .tool-icon svg`);
      assert.equal(await icon.getAttribute('data-icon'), 'map-pin');
      assert.equal(await icon.getAttribute('stroke-width'), '1');
      assert.equal(await icon.getAttribute('width'), '18');
    }
    const rows = await page.locator('.toolbar-parts .tool-button').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
    assert.equal(new Set(rows).size, 1);
    const centerRows = await page.locator('#authoring-tools > *').evaluateAll(elements => elements.map(element => Math.round(element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2)));
    assert.equal(new Set(centerRows).size, 1);
    const props = (await page.locator('#prop-controls').boundingBox())!;
    const reaction = (await page.locator('#reaction-more').boundingBox())!;
    assert.equal(props.y, reaction.y); assert.ok(props.x > reaction.x);
    const stickers = (await page.locator('#sticker-toolbar').boundingBox())!;
    assert.ok(reaction.x - stickers.x - stickers.width < 10);
    await page.locator('#zoom-in').click();
    await page.waitForFunction(()=>document.querySelector('#viewport')?.getAttribute('transform')?.includes('scale(1.25)'));
    assert.equal(await page.locator('#zoom-reset .tool-icon').innerText(), '125%');
    assert.equal(await page.locator('#zoom-reset .tool-caption').innerText(), '100%へ');
    await page.locator('#zoom-reset').click();
    await page.waitForFunction(()=>document.querySelector('#viewport')?.getAttribute('transform')?.includes('scale(1)'));
    assert.equal(await page.locator('#zoom-reset .tool-icon').innerText(), '100%');
    await call('desk_execute', { operations: [{ kind: 'add', object: { id: 'memo', type: 'text', x: 120, y: 120, text: 'Memo', reactions: ['○', '✕'] } }] });
    await call('desk_select', { ids: ['memo'] }); await page.locator('#reaction-more').click();
    assert.equal(await page.locator('[data-reaction="⭕"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-reaction="❌"]').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('[data-reactions="memo"] text').allTextContents(), ['⭕', '❌']);
    assert.deepEqual((await call('desk_get', { id: 'memo' })).reactions, ['○', '✕']);
    await page.locator('#canvas').dispatchEvent('keydown', { key: 'Escape', isComposing: true });
    assert.equal(await page.locator('#reaction-palette').isVisible(), true);
    await page.locator('[data-id="memo"] .markdown-text').dblclick();
    await page.locator('[data-inline-text]').fill('Uncommitted');
    await page.locator('[data-inline-text]').press('Escape');
    assert.equal(await page.locator('.inline-editor').count(), 0);
    assert.equal(await page.locator('#reaction-palette').isVisible(), true);
    assert.equal((await call('desk_get', { id: 'memo' })).text, 'Memo');
    await page.locator('#canvas').focus(); await page.keyboard.press('Escape');
    assert.equal(await page.locator('#reaction-palette').isVisible(), false);
    assert.deepEqual((await call('desk_selection')).ids, ['memo']);
    for (const width of [1400, 850, 390]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.locator('#reaction-more').isVisible(), true);
      assert.equal(await page.locator('[data-add="text"] .tool-caption').isVisible(), true);
      assert.equal(await page.locator('#clear-ai-pointing').isVisible(), true);
      assert.equal(await page.locator('#clear-ai-pointing .tool-caption').innerText(), 'AI指差し\n解除');
      const stamp = (await page.locator('#stamp-controls').boundingBox())!;
      const trigger = (await page.locator('#reaction-more').boundingBox())!;
      // Stationery controls may wrap onto the next row on narrow screens.
      assert.ok(trigger.y >= stamp.y);
      assert.ok(trigger.x >= 0 && trigger.x + trigger.width <= width);
      await page.locator('#reaction-more').click();
      const palette = (await page.locator('#reaction-palette').boundingBox())!;
      assert.ok(palette.x >= 0 && palette.x + palette.width <= width);
      await page.keyboard.press('Escape');
    }
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
