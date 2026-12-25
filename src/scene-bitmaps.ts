import { assetMime } from './asset-format';
import { dataBytes } from './binary-envelope';

// WebKitGTK spends time on long SVG image hrefs even when the image is off screen.
// Only the live view uses short URLs. Exports need the original bytes synchronously,
// before any wait during which the user could close the desk or delete a card.
const originals = new WeakMap<SVGImageElement, string>();
export function originalBitmapSource(image: SVGImageElement) { return originals.get(image); }

export class SceneBitmaps {
  // Per open desk. Replacing these on every tab switch forces WebKit to decode
  // the same pictures again. Identical cards within the desk share one URL.
  private urls = new Map<string, string>();

  display(image: SVGImageElement, src: string) {
    let url = this.urls.get(src);
    if (!url && /^data:image\/(png|jpeg);base64,/.test(src)) {
      try {
        // Decode directly to bytes where available, without an intermediate binary string.
        const bytes: Uint8Array<ArrayBuffer> = 'fromBase64' in Uint8Array && typeof Uint8Array.fromBase64 === 'function'
          ? Uint8Array.fromBase64(src.slice(src.indexOf(',') + 1)) : dataBytes(src);
        const type = assetMime(bytes);
        // Never promote an SVG or a mismatched payload to a same-origin blob.
        if (src.startsWith('data:' + type + ';base64,')) {
          url = URL.createObjectURL(new Blob([bytes], {type}));
          this.urls.set(src, url);
        }
      } catch { /* Invalid or unsupported input keeps the normal image path. */ }
    }
    if (url) {
      originals.set(image, src);
      image.addEventListener('error', () => image.setAttribute('href', src), {once: true});
    }
    image.setAttribute('href', url ?? src);
  }

  retain(scene: readonly {src?: string}[]) {
    if (!this.urls.size) return;
    const keep = new Set(scene.map(o => o.src));
    for (const [src, url] of this.urls) {
      if (keep.has(src)) continue;
      URL.revokeObjectURL(url);
      this.urls.delete(src);
    }
  }
}
