import { assetMime } from './asset-format';
import { dataBytes } from './binary-envelope';
import { MAX_ASSET_BYTES } from './data-limits';

// Only the live view and its size probes use short URLs. Exports need the original bytes synchronously,
// before any wait during which the user could close the desk or delete a card.
const originals = new WeakMap<SVGImageElement, string>();
export function originalBitmapSource(image: SVGImageElement) { return originals.get(image); }

type Bitmap = { url: string; bytes: number; timer?: ReturnType<typeof setTimeout> };

export class SceneBitmaps {
  // Per open desk. Replacing these on every tab switch forces WebKit to decode
  // the same pictures again. Identical cards within the desk share one URL.
  private urls = new Map<string, Bitmap>();

  sourceFor(src: string): string {
    const cached = this.urls.get(src);
    if (cached) {
      this.cancelRelease(cached);
      return cached.url;
    }
    if (/^data:image\/(png|jpeg);base64,/.test(src)) {
      try {
        // Decode directly to bytes where available, without an intermediate binary string.
        const bytes: Uint8Array<ArrayBuffer> = 'fromBase64' in Uint8Array && typeof Uint8Array.fromBase64 === 'function'
          ? Uint8Array.fromBase64(src.slice(src.indexOf(',') + 1)) : dataBytes(src);
        const type = assetMime(bytes);
        // Never promote an SVG or a mismatched payload to a same-origin blob.
        if (src.startsWith('data:' + type + ';base64,')) {
          const url = URL.createObjectURL(new Blob([bytes], {type}));
          this.urls.set(src, {url, bytes: bytes.byteLength});
          return url;
        }
      } catch { /* Invalid or unsupported input keeps the normal image path. */ }
    }
    return src;
  }

  display(image: SVGImageElement, src: string) {
    const url = this.sourceFor(src);
    if (url !== src) {
      originals.set(image, src);
      image.addEventListener('error', () => image.setAttribute('href', src), {once: true});
    }
    image.setAttribute('href', url);
  }

  private cancelRelease(bitmap: Bitmap) {
    if (bitmap.timer === undefined) return;
    clearTimeout(bitmap.timer);
    bitmap.timer = undefined;
  }

  private release(src: string, bitmap: Bitmap) {
    URL.revokeObjectURL(bitmap.url);
    this.urls.delete(src);
  }

  retain(scene: readonly {src?: string}[], undoGraceMs = 0) {
    if (!this.urls.size) return;
    const keep = new Set(scene.map(o => o.src));
    // Quick Undo can reuse the decoded image. Limit deleted images to one asset's
    // worth of bytes in total, and never extend a timer on subsequent renders.
    let remaining = MAX_ASSET_BYTES;
    for (const [src, bitmap] of this.urls) {
      if (keep.has(src)) {
        this.cancelRelease(bitmap);
      } else if (undoGraceMs > 0 && bitmap.bytes <= remaining) {
        remaining -= bitmap.bytes;
        bitmap.timer ??= setTimeout(() => this.release(src, bitmap), undoGraceMs);
      } else {
        this.cancelRelease(bitmap);
        this.release(src, bitmap);
      }
    }
  }
}
