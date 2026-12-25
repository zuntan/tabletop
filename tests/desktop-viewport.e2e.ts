import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeDeskFile } from '../src/desk-file';
import { Desk } from '../src/model';
import { desktopProfile } from './desktop-profile';
import { desktopBinary, launchDesktop, until } from './desktop-webdriver';
import { chooseNative, filePositions } from './native-menu';

test('WebKitGTK uses geometric text only during animated zoom and restores it on interruption', {
  skip: !desktopBinary || process.platform !== 'linux', timeout: 45000,
}, async t => {
  const app = await launchDesktop(await desktopProfile());
  try {
    await until(() => app.js("return document.querySelector('#connection')?.dataset.i18n === 'files:desktopReady'"));
    if (await app.js("return matchMedia('(prefers-reduced-motion: reduce)').matches")) {
      t.skip('Animated zoom is disabled by the desktop');
      return;
    }
    const probe = (interrupt: boolean) => app.js(`
      const objects = document.querySelector('#objects'), canvas = document.querySelector('#canvas');
      const text = document.createElementNS(objects.namespaceURI, 'text');
      text.textContent = '確認';
      objects.append(text);
      const mode = () => getComputedStyle(text).getPropertyValue('text-rendering').toLowerCase();
      const before = mode();
      document.querySelector('#zoom-in').click();
      const interrupt = arguments[0];
      return new Promise(resolve => requestAnimationFrame(() => {
        const during = mode();
        if (interrupt) canvas.dispatchEvent(new KeyboardEvent('keydown', {key:'Shift', bubbles:true}));
        const finish = () => {
          const result = [before, during, mode(), objects.hasAttribute('data-wheel-zoom')];
          text.remove();
          resolve(result);
        };
        if (interrupt) finish();
        else setTimeout(() => requestAnimationFrame(finish), 450);
      }));
    `, [interrupt]);
    for (const interrupt of [false, true]) {
      const [before, during, after, active] = await probe(interrupt);
      assert.equal(during, 'geometricprecision');
      assert.notEqual(before, during);
      assert.equal(after, before);
      assert.equal(active, false);
    }
  } finally { await app.stop(); }
});

test('desktop bitmap URLs survive tab switches, export as image pixels and are revoked on close', {
  skip: !desktopBinary || process.platform !== 'linux', timeout: 60000,
}, async () => {
  const app = await launchDesktop(await desktopProfile());
  try {
    await until(() => app.js("return document.querySelector('#connection')?.dataset.i18n === 'files:desktopReady'"));
    const [png, jpg] = await app.js(`
      const c = document.createElement('canvas'); c.width = 48; c.height = 32;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, 48, 32);
      return [c.toDataURL(), c.toDataURL('image/jpeg')];
    `);
    const desk = new Desk();
    desk.replaceDocument({settings: desk.settingsSnapshot(), objects: [png, png, jpg].map((src, i) =>
      ({id: 'photo' + i, type: 'image', x: i * 200, y: 0, width: 180, height: 154, src}))});
    await app.js(`
      const dt = new DataTransfer(), input = document.querySelector('#desk-file');
      dt.items.add(new File([Uint8Array.from(atob(arguments[0]), c => c.charCodeAt(0))], 'photos.tabletop'));
      input.files = dt.files; input.dispatchEvent(new Event('change', {bubbles:true}));
    `, [Buffer.from(await encodeDeskFile(desk)).toString('base64')]);
    await until(() => app.js("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(s => s.open)"));
    await app.js("return window.__TAURI__.core.invoke('desktop_message_box_probe', {action:'confirm'})");
    const urls = () => app.js("return [...document.querySelectorAll('#objects image')].map(el => el.getAttribute('href'))");
    await until(async () => (await urls()).length === 3);
    const initial = await urls();
    assert.equal(initial[0], initial[1]);
    assert.notEqual(initial[0], initial[2]);
    for (const url of initial) assert.match(url, /^blob:/);
    for (const format of ['png', 'pdf']) {
      const existing = await app.wd('/window/handles');
      await chooseNative(app.js, '#file-menu', filePositions['#open-desk-' + format]);
      let preview: string | undefined;
      await until(async () => !!(preview = (await app.wd('/window/handles')).find((h: string) => !existing.includes(h))));
      await app.wd('/window', {handle: preview});
      await until(() => app.js("return document.body.dataset.previewReady === 'true'"));
      const red = await app.js(`
        const image = document.querySelector('#preview-image'), c = document.createElement('canvas');
        c.width = image.naturalWidth; c.height = image.naturalHeight;
        const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0);
        return [1/6, 1/2, 5/6].map(x => [...ctx.getImageData(c.width*x, c.height/2, 1, 1).data]);
      `);
      for (const [r,g,b] of red) assert.ok(r > 240 && g < 16 && b < 16, format + ' ' + JSON.stringify(red));
      await app.wd('/window', {handle: app.main});
    }
    assert.deepEqual(await urls(), initial);
    // A failed short URL must fall back to the embedded source for that card alone.
    await app.js("document.querySelector('#objects image').dispatchEvent(new Event('error'))");
    assert.deepEqual(await urls(), [png, initial[1], initial[2]]);
    await app.click('#desk-tab-new');
    await until(async () => !(await urls()).length);
    await app.click('.desk-tab-select');
    await until(async () => (await urls()).length === 3);
    assert.deepEqual(await urls(), initial);
    await app.click('.desk-tab.active .desk-tab-close');
    await until(async () => !(await urls()).length);
    assert.equal(await app.js(`
      const image = new Image(); image.src = arguments[0];
      return image.decode().then(() => true, () => false);
    `, [initial[0]]), false);
  } finally { await app.stop(); }
});
