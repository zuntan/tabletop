import {toneTarget} from './tones';
import type { DeskObject } from './model';
import { objectPropertyNames } from './object-properties';
import { isShapeType } from './shape-definitions';
import { isUrlLink } from './link-values';
import { headSelectedProp } from './prop-selection';
import { supportsFill } from './fill-opacity';
import { clipFor, clipGroup } from './clip-bundles';
import { fileFor } from './clear-files';
import { rulerFor, rulerGroup } from './ruler-layout';

const contents = new Set(['text', 'url', 'qrText', 'mermaidSource', 'wireloomSource']);
const geometry = new Set(['x','y','x2','y2','width','height']);
/** Editing policy, shared by single and multiple selection. Published fields alone are not writable. */
export function propertyEditable(o: DeskObject, key: string, scene: DeskObject[], multiple = false): boolean {
  if (multiple && contents.has(key)) return false;
  const line = o.type === 'line';
  let applicable: boolean;
  if (key === 'tone') applicable=toneTarget(o);
  else if (key === 'calloutMode') applicable = o.type === 'text';
  else if (key === 'textFit') applicable = isShapeType(o.type);
  else applicable = objectPropertyNames(o).includes(key as keyof DeskObject);
  if (!applicable) return false;
  if (o.type === 'label' && !['x','y','text'].includes(key)) return false;
  if (o.type === 'clip' && ['width','height'].includes(key)) return false;
  if (key === 'text' && line || ['x2','y2'].includes(key) && !line) return false;
  if (['width','height'].includes(key) && (line || headSelectedProp(o))) return false;
  if (key === 'fillOpacity' && !supportsFill(o)) return false;
  if (isUrlLink(o) && o.linkDisplay === 'qr' && ['fill','fillOpacity','stroke','strokeWidth','textColor','cornerRadius','fontSize'].includes(key)) return false;
  if (key === 'padding' && o.type !== 'text') return false;
  if (key === 'cornerRadius' && !['text','roundedRect'].includes(o.type) && !isUrlLink(o)) return false;
  if (key === 'clipSize' && o.clipAutoSize) return false;
  if (key === 'clipOffset' && ['percent','base-short-side'].includes(o.clipOffsetMode ?? 'fixed')) return false;
  if (key === 'clipOffsetPercent' && !['percent','base-short-side'].includes(o.clipOffsetMode ?? 'fixed')) return false;
  const file = fileFor(scene, o.id);
  if (file && (['width','height'].includes(key) || file.id !== o.id && (geometry.has(key) || key.startsWith('ruler') || key.startsWith('clip') || key === 'calloutMode'))) return false;
  const clip = clipFor(scene, o.id), ruler = rulerFor(scene, o.id);
  // Standalone mouse locks do not prevent explicit property edits. Containers
  // retain their existing model-level structural restrictions.
  if (clip && ['x','y','width','height','clipAnchor','clipOffset','clipOffsetMode','clipOffsetPercent','clipSize','clipAutoSize'].includes(key)
    && clipGroup(scene,o.id).some(p=>p.locked)) return false;
  if (ruler && ['x','y','width','height','rulerMode','rulerThickness'].includes(key)
    && rulerGroup(scene,o.id).some(p=>p.locked)) return false;
  if (ruler && ruler.id !== o.id && ['x','y'].includes(key)) {
    const along = ruler.rulerAxis === 'vertical' ? 'y' : 'x';
    if (key !== along || (ruler.rulerMode ?? 'free') !== 'free') return false;
  }

  return true;
}

/** Coordinate edits to a selected owner suppress its selected papers. Clips translate only once. */
export function propertyTargets(objects: DeskObject[], key: string, scene: DeskObject[]): DeskObject[] {
  if (!['x','y'].includes(key)) return objects;
  const selected = new Set(objects.map(o=>o.id)), seen = new Set<string>();
  return objects.filter(o => {
    const owner = fileFor(scene,o.id) ?? clipFor(scene,o.id) ?? rulerFor(scene,o.id);
    if (!owner) return true;
    if (owner.id !== o.id && selected.has(owner.id)) return false;
    // Clips translate as one bundle even when just their papers are selected.
    if (owner.type === 'clip') { if (seen.has(owner.id)) return false; seen.add(owner.id); }
    return true;
  });
}
