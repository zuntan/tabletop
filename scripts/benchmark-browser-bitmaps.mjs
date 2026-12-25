// Linux, after npm run build. Compare the same script against each checkout's built browser.
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {crc32, deflateSync} from 'node:zlib';
import {Desk} from '../src/model.ts';
import {decodeDeskFile, encodeDeskFile} from '../src/desk-file.ts';
import {openTestDesk} from '../tests/desk-browser.ts';
import {respondToConfirm} from '../tests/confirm-response.ts';

const [kind, arg] = process.argv.slice(2);
const undoDelayMs = kind === 'cycle' ? Number(arg ?? 0) : 0;
assert.ok(process.platform === 'linux' && ['desk', 'distinct', 'repeated', 'cycle', 'history'].includes(kind) &&
  Number.isSafeInteger(undoDelayMs) && undoDelayMs >= 0,
  'Usage: node --import tsx scripts/benchmark-browser-bitmaps.mjs desk [FILE] | distinct | repeated | cycle [DELAY_MS] | history');

// Reproducible 512 × 384 RGB input, with enough entropy to keep encoded sizes comparable.
function png(seed) {
  const uint = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const chunk = (name, bytes) => {
    const data = Buffer.concat([Buffer.from(name), bytes]);
    return Buffer.concat([uint(bytes.length), data, uint(crc32(data))]);
  };
  const width = 512, height = 384, stride = 1 + width * 3, pixels = Buffer.alloc(stride * height);
  for (let i = 0; i < pixels.length; i++) {
    if (i % stride === 0) continue; // PNG filter byte
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    pixels[i] = seed & 255;
  }
  const header = Buffer.concat([uint(width), uint(height), Buffer.from([8, 2, 0, 0, 0])]);
  const data = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels, {level: 0})), chunk('IEND', Buffer.alloc(0))]);
  return 'data:image/png;base64,' + data.toString('base64');
}

async function fixture() {
  if (kind === 'desk') return readFile(resolve(arg ?? 'docs_devel/v0.6.0.tabletop'));
  const desk = new Desk(), first = png(1);
  const objects = Array.from({length: kind === 'cycle' || kind === 'history' ? 12 : 48}, (_, i) => ({
    id: 'sample-' + i, type: 'image', x: (i % 8) * 130, y: Math.floor(i / 8) * 112,
    width: 125, height: 108, src: i === 0 || kind === 'repeated' ? first : png(i + 1),
  }));
  if (kind === 'history') objects.push({id:'note', type:'text', text:'0', x:0, y:250});
  desk.replaceDocument({objects, settings: desk.settingsSnapshot()});
  return encodeDeskFile(desk);
}

// Only count resources, never retain nodes or initial data URLs in the page probe.
function probe() {
  const make = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
  const urls = new Set(), stats = window.bitmapStats = {created: 0, released: 0, loaded: 0, failed: 0};
  URL.createObjectURL = obj => {
    const url = make(obj);
    if (['image/png', 'image/jpeg'].includes(obj.type)) { urls.add(url); stats.created++; }
    return url;
  };
  URL.revokeObjectURL = url => { if (urls.delete(url)) stats.released++; revoke(url); };
  const create = document.createElementNS.bind(document);
  document.createElementNS = (...args) => {
    const el = create(...args);
    if (el instanceof SVGImageElement) {
      const record = ev => {
        if (el.matches('#objects image:is([href^="data:image/png;"],[href^="data:image/jpeg;"],[href^="blob:"])')) {
          stats[ev.type === 'load' ? 'loaded' : 'failed']++;
        }
      };
      el.addEventListener('load', record);
      el.addEventListener('error', record);
    }
    return el;
  };
}

// Include the dedicated test browser's children, including helpers omitted by CDP.
async function processIds(session) {
  const {processInfo} = await session.send('SystemInfo.getProcessInfo');
  const ids = new Set(processInfo.map(p => p.id));
  for (const pid of ids) {
    const children = await readFile('/proc/' + pid + '/task/' + pid + '/children', 'utf8');
    for (const child of children.trim().split(/\s+/)) if (Number(child)) ids.add(Number(child));
  }
  return [...ids].sort((a, b) => a - b);
}

async function measure(path, objects) {
  const size = objects.filter(o => o.type === 'image' && /^data:image\/(png|jpeg);base64,/.test(o.src)).length;
  const diagrams = objects.filter(o => o.type === 'wireloom').length;
  const {page, call, close, errors} = await openTestDesk('bitmap-memory', '(' + probe.toString() + ')()');
  try {
    const browser = page.context().browser(), bc = await browser.newBrowserCDPSession();
    const cdp = await page.context().newCDPSession(page);
    await delay(750);
    const ids = await processIds(bc);
    const nativeBase64 = await page.evaluate(() => typeof Uint8Array.fromBase64 === 'function');
    const result = {kind, chrome: browser.version(), nativeBase64, images: size, processes: ids.length};
    const mib = bytes => Math.round(bytes / 1048576 * 10) / 10;
    async function pss() {
      const values = await Promise.all(ids.map(async pid => {
        const rollup = await readFile('/proc/' + pid + '/smaps_rollup', 'utf8');
        return Number(rollup.match(/^Pss:\s*(\d+)/m)[1]);
      }));
      return mib(values.reduce((a, b) => a + b, 0) * 1024);
    }
    async function sample(label) {
      await cdp.send('HeapProfiler.collectGarbage');
      await delay(350);
      const heap = await cdp.send('Runtime.getHeapUsage');
      const readings = [await pss(), await pss(), await pss()].sort((a, b) => a - b);
      const stats = await page.evaluate(() => window.bitmapStats);
      assert.equal(stats.failed, 0);
      result[label] = {pssMiB: readings[1], heapMiB: mib(heap.usedSize), backingMiB: mib(heap.backingStorageSize), ...stats};
    }
    async function peak(label, action) {
      let done = false, max = 0;
      const polling = (async () => {
        do { max = Math.max(max, await pss()); await delay(12); } while (!done);
      })();
      try { await action(); } finally { done = true; await polling; }
      result[label] = max;
    }
    await sample('empty');
    await peak('loadPeakMiB', async () => {
      const confirmed = respondToConfirm(page);
      await page.locator('#desk-file').setInputFiles(path);
      await confirmed;
      await page.waitForFunction(() => document.querySelector('#message').textContent === '読込完了', null, {timeout: 60000});
      await page.waitForFunction(({size, diagrams}) => window.bitmapStats.loaded >= size &&
        document.querySelectorAll('[data-wireloom-status="ready"]').length === diagrams, {size, diagrams});
      await delay(1250);
    });
    await sample('settled');
    if (kind === 'history') {
      // Ten commits to a different card. Keep all images visible and all Undo entries alive.
      await peak('editPeakMiB', async () => {
        for (let i = 1; i <= 10; i++) {
          await call('desk_execute', {operations:[{kind:'update', id:'note', patch:{text:String(i)}}]});
        }
        await delay(700);
      });
      await sample('edited');
      assert.equal(result.edited.created, result.settled.created);
      const note = async () => (await call('desk_get', {id:'note'})).text;
      assert.equal(await note(), '10');
      await call('desk_undo');
      assert.equal(await note(), '9');
      await call('desk_redo');
      assert.equal(await note(), '10');
    }
    if (kind === 'cycle') {
      result.undoDelayMs = undoDelayMs;
      const operations = objects.map(o => ({kind: 'delete', id: o.id}));
      await peak('editPeakMiB', async () => {
        for (let i = 0; i < 10; i++) {
          await call('desk_execute', {operations});
          const loaded = await page.evaluate(() => window.bitmapStats.loaded);
          if (undoDelayMs) await delay(undoDelayMs);
          await call('desk_undo');
          await page.waitForFunction(n => window.bitmapStats.loaded >= n, loaded + size);
        }
        await delay(700);
      });
      await sample('restored');
      await call('desk_execute', {operations});
      await delay(1950);
      await sample('deleted');
      assert.equal(result.deleted.created, result.deleted.released);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(await processIds(bc), ids, 'Browser process set changed during measurement');
    console.log(JSON.stringify(result));
  } finally { await close(); }
}

const root = await mkdtemp(join(tmpdir(), 'tabletop-bitmap-'));
try {
  process.env.TABLETOP_SAVE_ROOT = root;
  const path = join(root, 'sample.tabletop'), bytes = await fixture();
  const {objects, warnings} = await decodeDeskFile(bytes);
  assert.deepEqual(warnings, []);
  await writeFile(path, bytes);
  await measure(path, objects);
} finally { await rm(root, {recursive: true, force: true}); }
