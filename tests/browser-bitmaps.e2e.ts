import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { decodeDeskFile } from '../src/desk-file';
import { openTestDesk } from './desk-browser';

test('browser image cards share Blob URLs only in the view and restore pixels after Undo', {timeout: 45000}, async () => {
  const {page, call, close, errors} = await openTestDesk('browser-bitmaps', `
    const decode = HTMLImageElement.prototype.decode;
    window.probes = [];
    HTMLImageElement.prototype.decode = function () {
      window.probes.push(this.src);
      return decode.call(this);
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    window.released = [];
    URL.revokeObjectURL = url => { window.released.push(url); revoke(url); };
  `);
  try {
    const [png, jpeg] = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 48;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = 'red'; ctx.fillRect(0, 0, 64, 48);
      const red = canvas.toDataURL();
      ctx.fillStyle = 'lime'; ctx.fillRect(0, 0, 64, 48);
      return [red, canvas.toDataURL('image/jpeg')];
    });
    const sources = [png, png, jpeg];
    await call('desk_execute', {operations: sources.map((src, i) => ({
      kind: 'add', object: {id: 'photo' + i, type: 'image', x: i * 180, y: 0, width: 160, height: 154, src},
    }))});
    const urls = () => page.locator('#objects image').evaluateAll(images => images.map(el => el.getAttribute('href')!));
    const decodes = (src: string) => page.evaluate(url => {
      const image = new Image(); image.src = url;
      return image.decode().then(() => true, () => false);
    }, src);
    const original = await urls();
    assert.equal(original.length, 3);
    assert.equal(original[0], original[1]);
    assert.notEqual(original[0], original[2]);
    // Reading the natural dimensions through a second data URL would load these images twice.
    const probes = await page.evaluate(() => (window as Window & {probes?: string[]}).probes!);
    assert.ok(original.every(url => probes.includes(url)));
    assert.ok(sources.every(src => !probes.includes(src)));
    for (const url of new Set(original)) {
      assert.match(url, /^blob:/);
      assert.ok(await decodes(url));
    }
    assert.deepEqual((await call('desk_state')).objects.map((o: {src: string}) => o.src), sources);
    const download = page.waitForEvent('download');
    await page.locator('#file-menu').click(); await page.locator('#download-desk').click();
    const saved = await decodeDeskFile(await readFile((await (await download).path())!));
    assert.deepEqual(saved.objects.map(o => o.src), sources);

    await call('desk_execute', {operations: [{kind:'delete', id:'photo0'}]});
    assert.deepEqual(await urls(), original.slice(1));
    assert.ok(await decodes(original[0]));
    await call('desk_execute', {operations: [{kind:'delete', id:'photo1'}]});
    await call('desk_undo');
    assert.deepEqual(await urls(), original.slice(1));
    await call('desk_execute', {operations: [{kind:'delete', id:'photo1'}]});
    await page.waitForFunction(url => (window as Window & {released?: string[]}).released!.includes(url), original[0]);
    assert.equal(await decodes(original[0]), false);
    await call('desk_undo');
    const restored = await urls();
    assert.match(restored[0], /^blob:/);
    assert.notEqual(restored[0], original[0]);
    assert.equal(restored[1], original[2]);

    // Capture the actual PNG preview, including both image formats.
    const opened = page.waitForEvent('popup');
    await page.locator('#file-menu').click(); await page.locator('#open-desk-png').click();
    const preview = await opened;
    await preview.waitForURL(/^blob:/);
    const colors = await preview.locator('img').evaluate(async el => {
      const image = el as HTMLImageElement;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0);
      return [0.25, 0.75].map(x => [...ctx.getImageData(canvas.width*x, canvas.height*0.6, 1, 1).data]);
    });
    assert.ok(colors[0][0] > 240 && colors[0][1] < 16 && colors[1][0] < 16 && colors[1][1] > 240);
    await preview.close();
    assert.deepEqual(await urls(), restored);
    await page.locator('[data-id="photo1"] image').evaluate(el => el.dispatchEvent(new Event('error')));
    assert.deepEqual(await urls(), [png, original[2]]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
