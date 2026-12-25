// Run with node --import tsx. Only operates on a disposable copy in a fresh GUI session.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { openTestDesk } from '../tests/desk-browser.ts';
import { desktopProfile } from '../tests/desktop-profile.ts';
import { desktopBinary, launchDesktop, until } from '../tests/desktop-webdriver.ts';

const [edition, file, repetitions = '3', x = '2472', y = '65320', zoom = '0.32'] = process.argv.slice(2);
const runs = Number(repetitions);
const camera = {center: {x: Number(x), y: Number(y)}, zoom: Number(zoom), durationMs: 0};
assert.ok(['desktop', 'chrome'].includes(edition) && file && Number.isInteger(runs) && runs > 0,
  'Usage: node --import tsx scripts/benchmark-viewport.mjs desktop|chrome FILE [RUNS [X Y ZOOM]]');
assert.ok(Number.isFinite(camera.center.x) && Number.isFinite(camera.center.y) && camera.zoom >= .01 && camera.zoom <= 4);
const profile = await desktopProfile();
const path = join(profile.XDG_DATA_HOME, 'bench.tabletop');
await copyFile(file, path);
const sha256 = createHash('sha256').update(await readFile(path)).digest('hex');
const report = data => console.log(JSON.stringify({edition, ...data}));

// Identical page-side code in WebKitWebDriver and Playwright. Measure rAF opportunities,
// not compositor presents. One event per frame at most, so report the actual input span.
function exercise(pan) {
  const canvas = document.querySelector('#canvas'), viewport = document.querySelector('#viewport');
  const rect = canvas.getBoundingClientRect(), initial = viewport.getAttribute('transform');
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) throw Error('Expected visible animated desk');
  const intervals = [];
  let start, last, lastInput, inputCount = 0, firstChange, firstFrame, lastChange, updates = 0;
  const time = () => performance.now() - start;
  const observer = new MutationObserver(() => {
    if (!updates && viewport.getAttribute('transform') === initial) return;
    if (!updates++) {
      firstChange = time();
      requestAnimationFrame(() => { firstFrame = time(); });
    }
    lastChange = time();
  });
  observer.observe(viewport, {attributes: true, attributeFilter: ['transform']});
  if (pan) canvas.dispatchEvent(new KeyboardEvent('keydown', {bubbles: true, key: 'Control', ctrlKey: true}));
  return new Promise(resolve => {
    function frame() {
      start ??= performance.now();
      const ms = time();
      if (last !== undefined) intervals.push(ms - last);
      last = ms;
      if (inputCount < 24 && ms >= inputCount * 65) {
        lastInput = ms;
        canvas.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true, cancelable: true, ctrlKey: pan,
          clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
          deltaY: (Math.floor(inputCount / 6) % 2 ? 1 : -1) * (pan ? 45 : 120),
        }));
        inputCount++;
      }
      if (inputCount < 24 || ms < 1660) return requestAnimationFrame(frame);
      const fps = intervals.length * 1000 / ms;
      intervals.sort((a, b) => a - b);
      const percentile = p => intervals[Math.ceil(intervals.length * p) - 1];
      // Include the final chase, and let the human-scroll guard expire before the next move.
      setTimeout(() => requestAnimationFrame(() => {
        observer.disconnect();
        if (pan) canvas.dispatchEvent(new KeyboardEvent('keyup', {bubbles: true, key: 'Control'}));
        resolve({fps, medianMs: percentile(.5), p95Ms: percentile(.95), maxMs: percentile(1),
          firstChangeMs: firstChange, firstFrameMs: firstFrame, inputMs: lastInput, settleMs: lastChange - lastInput, updates});
      }), 550);
    }
    requestAnimationFrame(frame);
  });
}

async function measure(call, evaluate, load) {
  for (const scene of ['empty', 'fixture']) {
    if (scene === 'fixture') await load();
    await delay(scene === 'empty' ? 750 : 2000);
    const {count, revision} = await call('desk_summary');
    const info = await evaluate(() => {
      const c = document.querySelector('#canvas');
      return {width: c.clientWidth, height: c.clientHeight, dpr: devicePixelRatio, ua: navigator.userAgent};
    });
    report({scene, count, sha256, camera, ...info});
    for (let run = 1; run <= (scene === 'empty' ? 1 : runs); run++) {
      for (const pan of [true, false]) {
        await call('desk_camera_move', camera);
        await delay(450);
        const sample = await evaluate(exercise, pan);
        const end = await call('desk_camera_get');
        assert.ok(sample.updates > 0 && Number.isFinite(sample.firstFrameMs), 'Missing camera animation');
        assert.ok(Math.abs(end.zoom - camera.zoom) < 1e-6 &&
          Math.hypot(end.center.x - camera.center.x, end.center.y - camera.center.y) * end.zoom < 1,
          JSON.stringify({pan,sample,end}));
        report({scene, run, operation: pan ? 'pan' : 'zoom',
          ...Object.fromEntries(Object.entries(sample).map(([k, v]) => [k, Math.round(v * 10) / 10]))});
      }
    }
    assert.equal((await call('desk_summary')).revision, revision);
  }
}

async function desktop() {
  assert.ok(desktopBinary, 'Set TABLETOP_DESKTOP_BINARY to the absolute path of the desktop debug binary');
  const app = await launchDesktop({...profile, TABLETOP_SAVE_ROOT: profile.XDG_DATA_HOME});
  const client = new Client({name: 'Viewport benchmark', version: '1'});
  try {
    let uri;
    await until(async () => !!(uri = await app.js("return window.__TAURI__.core.invoke('agent_network').then(n => n.active?.endpoints[0])")));
    assert.match(uri, /^tcp:\/\/127\.0\.0\.1:\d+$/);
    await client.connect(new StdioClientTransport({command: desktopBinary, args: ['--mcp', '--connect', uri]}));
    const request = async (name, args = {}) => {
      const result = await client.callTool({name, arguments: args});
      if (result.isError && name !== 'app_connect') throw Error(result.content[0].text);
      return JSON.parse(result.content[0].text);
    };
    const approval = await request('app_connect', {name: 'Viewport benchmark'});
    assert.equal(approval.state, 'pending');
    await app.at('#code');
    assert.equal(await app.js("return document.querySelector('#code').textContent"), approval.code);
    await app.click('#actions button:last-child');
    await until(async () => (await app.wd('/window/handles')).length === 1);
    await app.wd('/window', {handle: app.main});
    await until(async () => (await request('desk_connection_info')).connected);
    let {deskId} = await request('desk_open');
    await measure((name, args) => request(name, {deskId, ...args}),
      (fn, arg) => app.js('return (' + fn.toString() + ')(arguments[0])', [arg ?? null]),
      async () => { ({deskId} = await request('desk_open', {path})); });
  } finally {
    await client.close();
    await app.stop();
  }
}

async function chrome() {
  const {page, call, close, errors} = await openTestDesk('viewport-benchmark', undefined, undefined, 'ja-JP', false);
  try {
    await page.setViewportSize({width: 1433, height: 935});
    await measure(call, (fn, arg) => page.evaluate(fn, arg), async () => {
      const {sessionId, revision} = await call('desk_summary');
      await call('desk_load', {path, confirm: true, expectedSessionId: sessionId, expectedRevision: revision});
    });
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}
await (edition === 'desktop' ? desktop() : chrome());
