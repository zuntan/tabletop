import {MAX_DESK_BYTES,MAX_ASSET_BYTES,MAX_MANIFEST_BYTES,MAX_OBJECTS} from './data-limits';
import { publishObject } from './object-properties';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { z } from 'zod';
import { Desk } from './model';
import { zipChecksums, verifyZipEntries } from './zip-integrity';
import { sha256Hex } from './portable-crypto';

export const MAX_DESK_FILE_BYTES = MAX_DESK_BYTES;
const assetPath = /^assets\/[a-f0-9]{64}\.(png|jpeg|gif|webp|svg)$/;
const mimeExtensions: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpeg',
  'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
const manifestSchema = z.object({ format: z.literal('tabletop'), version: z.literal(1),
  objects: z.array(z.record(z.string(), z.unknown())).max(MAX_OBJECTS), settings: z.unknown(),
  assets: z.record(z.string(), z.object({ path: z.string().regex(assetPath),
    mime: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml']) }).strict()),
}).strict();
const missingSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160"><rect width="320" height="160" fill="#f1f5f9"/><text x="160" y="85" text-anchor="middle" fill="#64748b" font-size="18">Missing image</text></svg>';
const missingSource = `data:image/svg+xml;base64,${btoa(missingSvg)}`;
function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
async function digest(bytes: Uint8Array): Promise<string> {
  return sha256Hex(bytes);
}
function validateDocument(input: unknown) {
  const validator = new Desk();
  validator.replaceDocument(input);
  return { objects: validator.snapshot(), settings: validator.settingsSnapshot() };
}

/** No remote URL is fetched. All archive operations stay in memory. */
export async function encodeDeskFile(desk: Desk): Promise<Uint8Array> {
  const document = validateDocument({ objects: desk.snapshot(), settings: desk.settingsSnapshot() });
  const files: Record<string, Uint8Array> = Object.create(null);
  const assets: Record<string, { path: string; mime: string }> = Object.create(null);
  let total = 0;
  const objects: Record<string, unknown>[] = [];
  for (const object of document.objects) {
    const copy: Record<string, unknown> = { ...publishObject(object) };
    const source=copy.src;
    if (typeof source==='string'&&source.startsWith('data:')) {
      const match = /^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/.exec(source);
      if (!match) throw new Error('Invalid embedded image');
      const bytes = Uint8Array.from(atob(match[2].replace(/\s/g, '')), char => char.charCodeAt(0));
      if (!bytes.length || bytes.length > MAX_ASSET_BYTES) throw new Error('Image exceeds 10MB');
      const hash = await digest(bytes);
      const path = `assets/${hash}.${mimeExtensions[match[1]]}`;
      if (!files[path]) { files[path] = bytes; total += bytes.length; }
      if (total > MAX_DESK_FILE_BYTES) throw new Error('Desk exceeds 250MB');
      assets[object.id] = { path, mime: match[1] };
      delete copy.src;
    }
    objects.push(copy);
  }
  files['manifest.json'] = strToU8(JSON.stringify({ format: 'tabletop', version: 1, objects, settings: document.settings, assets }));
  if (files['manifest.json'].length > MAX_MANIFEST_BYTES) throw new Error('Manifest exceeds 10MB');
  const archive = zipSync(files, { level: 0 });
  if (archive.length > MAX_DESK_FILE_BYTES) throw new Error('Desk file exceeds 250MB');
  return archive;
}

export async function decodeDeskFile(bytes: Uint8Array) {
  if (bytes.length > MAX_DESK_FILE_BYTES) throw new Error('Desk file exceeds 250MB');
  const checksums = zipChecksums(bytes);
  const names = new Set<string>();
  let total = 0;
  const files = unzipSync(bytes, { filter: file => {
    if (names.has(file.name) || names.size >= MAX_OBJECTS+1) throw new Error('Duplicate or excessive ZIP entries');
    names.add(file.name);
    if (file.name !== 'manifest.json' && !assetPath.test(file.name)) throw new Error('Invalid ZIP entry path');
    const limit = file.name === 'manifest.json' ? MAX_MANIFEST_BYTES : MAX_ASSET_BYTES;
    total += file.originalSize;
    if (file.originalSize > limit || total > MAX_DESK_FILE_BYTES) throw new Error('Expanded archive exceeds limit');
    return true;
  } });
  verifyZipEntries(files, checksums);
  if (!files['manifest.json']) throw new Error('Missing manifest.json');
  const manifest = manifestSchema.parse(JSON.parse(strFromU8(files['manifest.json'])));
  const ids = new Set(manifest.objects.map(object => object.id));
  const warnings: string[] = [];
  const sources = new Map<string, string>();
  for (const [id, asset] of Object.entries(manifest.assets)) {
    if (!ids.has(id) || !asset.path.endsWith(`.${mimeExtensions[asset.mime]}`)) throw new Error('Invalid asset reference');
    const data = files[asset.path];
    if (!data) { warnings.push(id); sources.set(id, missingSource); continue; }
    if (!data.length || await digest(data) !== asset.path.slice(7, 71)) throw new Error('Corrupt asset');
    sources.set(id, `data:${asset.mime};base64,${base64(data)}`);
  }
  const objects = manifest.objects.map(object => {
    const src = sources.get(String(object.id));
    if (src && object.src !== undefined) throw new Error('Conflicting asset reference');
    // Older encoders attached unused src attributes that publication removed from non-media cards.
    return src && ['image','svg','prop'].includes(String(object.type)) ? { ...object, src } : object;
  });
  return { ...validateDocument({ objects, settings: manifest.settings }), warnings };
}
