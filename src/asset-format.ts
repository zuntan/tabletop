import {MAX_ASSET_BYTES} from './data-limits';

export const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'];

export function assetMime(bytes:Uint8Array){
  if (!bytes.length || bytes.length > MAX_ASSET_BYTES) throw new Error('Asset must be between 1 byte and 10MB');
  let mimeType: string;
  const prefix = (start:number,end:number)=>String.fromCharCode(...bytes.subarray(start,end));
  if (prefix(0,8)==="\x89PNG\r\n\x1a\n") mimeType = 'image/png';
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mimeType = 'image/jpeg';
  else if (/^GIF8[79]a$/.test(prefix(0,6))) mimeType = 'image/gif';
  else if (prefix(0,4) === 'RIFF' && prefix(8,12) === 'WEBP') mimeType = 'image/webp';
  else {
    const source = new TextDecoder().decode(bytes).trim();
    const root = source.replace(/^<\?xml[^]*?\?>\s*/i, '').split('>')[0];
    if (/<!DOCTYPE|<!ENTITY/i.test(source) || !/^<svg\s/i.test(root) ||
      !/\sxmlns\s*=\s*['"]http:\/\/www\.w3\.org\/2000\/svg['"]/.test(root)) {
      throw new Error('Supported assets: PNG, JPEG, GIF, WebP, standalone SVG without DOCTYPE/ENTITY');
    }
    mimeType = 'image/svg+xml';
  }
  return mimeType;
}
