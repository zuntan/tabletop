import definitions from './stamp-catalog.json';

/** Pattern-owned appearance; instances retain only identity, extra text and rotation. */
export const stampPatterns = definitions.patterns.map(pattern => ({ ...pattern, ...definitions.appearance }));
export const fallbackStamp = { ...definitions.fallback, ...definitions.appearance };
export type Stamp = { designId: string; text: string; angle: number };
export function stampPattern(id: string) { return stampPatterns.find(pattern => pattern.id === id) ?? fallbackStamp; }
export function createStamp(designId: string, dated: boolean, now = new Date()): Stamp {
  const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('.');
  // SVG's negative rotation lifts the right side: left-downward as with a right-handed press.
  return { designId, text: dated ? date : '', angle: -(3 + now.getDay()) };
}
