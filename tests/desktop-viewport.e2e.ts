import assert from 'node:assert/strict';
import { test } from 'node:test';
import { desktopProfile } from './desktop-profile';
import { desktopBinary, launchDesktop, until } from './desktop-webdriver';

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
