import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { test } from 'node:test';
import { originalBitmapSource, SceneBitmaps } from '../src/scene-bitmaps';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
function display(bitmaps: SceneBitmaps, src: string) {
  const image = new EventTarget() as SVGImageElement;
  let href = '';
  image.setAttribute = (name, value) => { assert.equal(name, 'href'); href = value; };
  bitmaps.display(image, src);
  return {image, href};
}

test('bitmap URLs live until the last card using that source leaves the scene', async () => {
  const bitmaps = new SceneBitmaps();
  const {image, href} = display(bitmaps, png);
  try {
    const data = resolveObjectURL(href)!;
    assert.equal(data.type, 'image/png');
    assert.deepEqual(Buffer.from(await data.arrayBuffer()), Buffer.from(png.split(',')[1], 'base64'));
    bitmaps.retain([{src: png}]);
    assert.equal(display(bitmaps, png).href, href);
    bitmaps.retain([{}]);
    assert.equal(resolveObjectURL(href), undefined);
    assert.equal(originalBitmapSource(image), png);
    assert.notEqual(display(bitmaps, png).href, href);
  } finally { bitmaps.retain([]); }
});

test('external, vector, malformed and mislabeled images keep their original source', () => {
  const bitmaps = new SceneBitmaps();
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64');
  for (const src of ['https://example.org/image.png', 'data:image/png;base64,%%%',
    'data:image/svg+xml;base64,' + svg, 'data:image/png;base64,' + svg, png.replace('image/png', 'image/jpeg')]) {
    const {image, href} = display(bitmaps, src);
    assert.equal(href, src);
    assert.equal(originalBitmapSource(image), undefined);
  }
});
