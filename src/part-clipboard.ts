import {knownTone,toneFamily} from './tones';
import { DeskError } from './desk-errors';
import {snapInterval} from './grid-settings';
import {packEnvelope} from './binary-envelope';
import {MAX_DESK_BYTES,MAX_OBJECTS} from './data-limits';
import {clipboardTransferSchema,type ClipboardTransfer} from './clipboard-transfer';
import type {Settings} from './settings';
import type { Desk, DeskObject, Operation } from './model';
import { bounds, endpoints, isConnector, type Point } from './geometry';
import { randomUuid } from './portable-crypto';

export const partClipboardType = 'application/x-tabletop-copy';
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

/** External applications receive text only. Part identity never comes from plain text. */
export function partClipboardText(objects: DeskObject[]): string {
  return objects.flatMap(object => {
    if (object.type === 'image' || object.type === 'clip' || object.type==='ruler' || isConnector(object)) return [];
    if(object.type==='qrcode')return [object.qrText??''];
    if (object.type === 'wireloom') return [object.wireloomSource??''];
    if (object.type === 'mermaid') return [object.mermaidSource ?? ''];
    if ((object.type === 'svg' || object.type === 'prop')) {
      const match = /^data:image\/svg\+xml;base64,([A-Za-z0-9+/=\s]+)$/.exec(object.src ?? '');
      if (!match) return []; // Copying a remote SVG must not fetch its URL.
      return [new TextDecoder().decode(Uint8Array.from(atob(match[1]), char => char.charCodeAt(0)))];
    }
    if (object.type === 'web' || object.type === 'link') return [[object.text, object.url].filter(Boolean).join('\n')];
    return [object.text];
  }).filter(text => text.length > 0).join('\n\n');
}

export function singleClipboardUrl(text: string): string | null {
  const source = text.trim();
  if (!/^https?:\/\/[^\s<>"'`\\]+$/i.test(source) || source.length > 4096) return null;
  try {
    const url = new URL(source);
    return url.hostname && !/[.,;!]$/.test(source) ? source : null;
  } catch { return null; }
}

/** Last copy stays in this tab; another paired tab may request it by the exact token. */
export class PartClipboard {
  private snapshot?: { token: string; objects: DeskObject[]; series:Settings['series']; pasted: number };
  clear() { this.snapshot = undefined; }
  write(data: Pick<DataTransfer, 'setData' | 'getData'>, objects: DeskObject[], series:Settings['series']=[]) {
    if (!objects.length) throw new DeskError('copySelect');
    if (objects.length > MAX_OBJECTS) throw new DeskError('copyCount');
    if(packEnvelope({objects,series}).length>MAX_DESK_BYTES)throw new DeskError('copySize');
    const text = partClipboardText(objects), token = randomUuid();
    data.setData('text/plain', text);
    // HTML provides the same-tab marker to the toolbar's async clipboard reader too.
    data.setData('text/html', `<pre data-tabletop-copy="${token}">${escapeHtml(text)}</pre>`);
    data.setData(partClipboardType, token);
    if (data.getData(partClipboardType) !== token) throw new DeskError('clipboardWrite');
    const used=new Set(objects.filter(o=>o.type==='label').map(o=>o.seriesId));
    this.snapshot = { token, objects: structuredClone(objects),series:structuredClone(series.filter(s=>used.has(s.id))), pasted: 0 };
    return { text, count: objects.length };
  }
  matches(token: string, html: string): boolean {
    if (!this.snapshot) return false;
    const marker = /data-tabletop-copy=["']([a-f0-9-]{36})["']/.exec(html)?.[1];
    return token === this.snapshot.token || marker === this.snapshot.token;
  }
  export(token:string):ClipboardTransfer|null{
    if(!this.snapshot||this.snapshot.token!==token)return null;
    const {objects,series}=this.snapshot;return structuredClone({token,objects,series});
  }
  pasteRemote(desk:Desk,raw:unknown,token:string,delta:{x:number;y:number}):string[]{
    if(packEnvelope(raw).length>MAX_DESK_BYTES)throw new DeskError('copySize');
    const transfer=clipboardTransferSchema.parse(raw);
    if(transfer.token!==token)throw new Error('Clipboard token mismatch');
    const clipboard=new PartClipboard();clipboard.snapshot={...transfer,pasted:0};
    return clipboard.paste(desk,{series:transfer.series,delta});
  }
  paste(desk: Desk,remote?:{series:Settings['series'];delta:Point},at?:Point): string[] {
    if (!this.snapshot) throw new DeskError('copyAgain');
    const { objects, pasted } = this.snapshot;
    const ids = new Map(objects.map(object => [object.id, `${object.type}-${randomUuid()}`]));
    const grid=desk.settingsSnapshot().grid,step=grid.enabled?snapInterval(grid):24;
    const offset = remote?.delta??(at?{
      x:at.x-Math.min(...objects.map(o=>bounds(o).x)),
      y:at.y-Math.min(...objects.map(o=>bounds(o).y)),
    }:{x:step*(pasted+1),y:step*(pasted+1)});
    const operations: Operation[] = [];
    const seriesIds=new Map<string,string>();
    if(remote){
      for(const seriesId of new Set(objects.filter(o=>o.type==='label').map(o=>o.seriesId!))){
        const series=remote.series.find(s=>s.id===seriesId);if(!series)throw new Error('Copied pin series unavailable');
        const id='series-'+randomUuid();seriesIds.set(seriesId,id);operations.push({kind:'series_add',series:{...series,id}});
      }
    }
    const junctions = new Map<string, string>();
    for (const object of objects) {
      const id = ids.get(object.id)!;
      if (object.type === 'label') {
        operations.push({ kind: 'label_add', id, seriesId: seriesIds.get(object.seriesId!)??object.seriesId!, x: object.x + offset.x, y: object.y + offset.y, description: object.description });
        const decoration = {
          ...(object.locked || object.reactions?.length ? {locked:!!object.locked,reactions:[...object.reactions??[]]} : {}),
          ...(object.reactionSize!==undefined?{reactionSize:object.reactionSize}:{}),
          ...(object.reactionFixed!==undefined?{reactionFixed:object.reactionFixed}:{}),
          ...(object.reactionPlacement!==undefined?{reactionPlacement:object.reactionPlacement}:{}),
        };
        if(Object.keys(decoration).length)operations.push({kind:'update',id,patch:decoration});
        if (object.attachment && ids.has(object.attachment.objectId)) operations.push({ kind: 'update', id,
          patch: { attachment: { ...object.attachment, objectId: ids.get(object.attachment.objectId)! } } });
      } else {
        const copy = { ...object, id, x: object.x + offset.x, y: object.y + offset.y };
        // Copy the displayed solid fallback without inheriting another desk's preset.
        // Future IDs stay on the source; new add operations accept known presets only.
        if(toneFamily(object)&&!knownTone(object.tone))copy.tone='none';
        if(object.type==='wayfinder'&&object.attachment)copy.attachment=ids.has(object.attachment.objectId)?{...object.attachment,objectId:ids.get(object.attachment.objectId)!}:null;
        if (object.type === 'file') copy.fileMembers=object.fileMembers?.filter(id=>ids.has(id)).map(id=>ids.get(id)!);
        if(object.type==='ruler')copy.rulerMembers=object.rulerMembers?.filter(m=>ids.has(m.id)).map(m=>({...m,id:ids.get(m.id)!}));
        if (object.type === 'clip') copy.clipMembers = object.clipMembers?.filter(id=>ids.has(id)).map(id=>ids.get(id)!);
        if (object.callout) {
          const binding = object.callout.binding, target = binding && ids.get(binding.objectId);
          copy.callout = { ...object.callout, x: object.callout.x + offset.x, y: object.callout.y + offset.y,
            binding: binding && target ? { ...binding, objectId: target } : null };
        }
        if (isConnector(object)) {
          const points = endpoints(object);
          Object.assign(copy, { x: points.start.x + offset.x, y: points.start.y + offset.y, x2: points.end.x + offset.x, y2: points.end.y + offset.y });
          for (const field of ['startJunction', 'endJunction'] as const) {
            const junction = object[field];
            if (junction) {
              if (!junctions.has(junction)) junctions.set(junction, 'junction-' + randomUuid());
              copy[field] = junctions.get(junction)!;
            }
          }
          for (const field of ['startBinding', 'endBinding'] as const) {
            const binding = object[field], target = binding && ids.get(binding.objectId);
            copy[field] = binding && target ? { ...binding, objectId: target } : null;
          }
        }
        operations.push({ kind: 'add', object: copy });
      }
    }
    if (operations.length > MAX_OBJECTS*4) throw new DeskError('pasteOperationLimit');
    desk.execute({ actor: 'human', expectedRevision: desk.revision, snap: 'exact', operations });
    if(!at)this.snapshot.pasted++;
    return [...ids.values()];
  }
}
