import type {ControlDesk} from './control-desk';
import { uiErrorMessage } from './i18n/errors';
import { t } from './i18n';
import type { Desk, DeskObject, Operation } from './model';
import { syncPropertySelection, propertyValue, propertyFieldPatch } from './properties';

import { setPresetGuard } from './number-presets';
import { propertyEditable, propertyTargets } from './property-selection';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isControl = (value: unknown): value is Control => value instanceof HTMLInputElement || value instanceof HTMLTextAreaElement || value instanceof HTMLSelectElement;

/** Drafts are local; commit one field per edit, never an unrelated field's pending text. */
export function createPropertyEditor(form: HTMLFormElement, desk: ControlDesk,
  apply: (operations: Operation[]) => void, report: (message: string) => void) {
  let shownIds: string[] = [];
  const selectionKey = () => JSON.stringify(shownIds.slice().sort());
  const currentObjects = () => shownIds.map(id => desk.get(id));
  const baseValues = (key: string) => JSON.stringify(currentObjects().map(o => [o.id, propertyValue(o,key)]).sort());
  const drafts = new Map<Control, { selection: string; base: string; value: string }>();
  const composing = new Set<Control>();
  let selectionEpoch = 0;
  for (const input of form.elements) {
    if (!(input instanceof HTMLInputElement || input instanceof HTMLSelectElement) || !input.name) continue;
    setPresetGuard(input, () => {
      const epoch = selectionEpoch, selection = selectionKey(), base = baseValues(input.name);
      return () => {
        try {
          if (epoch === selectionEpoch && selection === selectionKey()
            && selection === JSON.stringify(desk.selected().slice().sort())
            && base === baseValues(input.name)) return true;
        } catch { /* A target was removed while the palette was open. */ }
        report(t('editing:changedDraft'));
        return false;
      };
    });
  }
  function restore(input: Control) {
    drafts.delete(input);
    try { syncPropertySelection(form, currentObjects(), desk.snapshot()); for (const [control,draft] of drafts) if (!control.disabled) control.value=draft.value; } catch { /* Target was removed. */ }
  }
  function commit(input: Control) {
    if (input.disabled || !input.name || composing.has(input)) return;
    const draft = drafts.get(input);
    if (!shownIds.length || draft && draft.selection !== selectionKey()) { restore(input); return; }
    if (input.dataset.mixed === 'true' && !input.value && !draft) return;
    try {
      const objects = currentObjects(), scene = desk.snapshot();
      if (JSON.stringify(desk.selected().slice().sort()) !== selectionKey()) throw new Error(t('editing:changedDraft'));
      if (draft && baseValues(input.name) !== draft.base) throw new Error(t('editing:changedDraft'));
      if (!propertyTargets(objects,input.name,scene).every(o => propertyEditable(o,input.name,scene,objects.length>1))) throw new Error(t('editing:changedDraft'));
      if (!input.checkValidity()) throw new Error(t('editing:invalidValue'));
      const operations: Operation[] = propertyTargets(objects,input.name,scene).flatMap(object => {
        const patch = propertyFieldPatch(input.name,input.value,object);
        return Object.keys(patch).length ? [{kind:'update' as const,id:object.id,patch}] : [];
      });
      drafts.delete(input);
      if (operations.length) apply(operations);
    } catch (error) {
      restore(input); report(uiErrorMessage(error));
    }
  }
  form.addEventListener('input', event => {
    const input = event.target;
    if (!isControl(input) || !input.name || input.disabled || !shownIds.length) return;
    const old = drafts.get(input);
    drafts.set(input, { selection: selectionKey(), base: old?.base ?? baseValues(input.name), value: input.value });
  });
  form.addEventListener('change', event => { if (isControl(event.target)) commit(event.target); });
  form.addEventListener('focusout', event => { if (isControl(event.target) && drafts.has(event.target)) commit(event.target); });
  form.addEventListener('compositionstart', event => { if (isControl(event.target)) composing.add(event.target); });
  form.addEventListener('compositionend', event => {
    if (!isControl(event.target)) return;
    composing.delete(event.target);
    if (document.activeElement !== event.target) commit(event.target);
  });
  form.addEventListener('keydown', event => {
    const input = event.target;
    if (!isControl(input) || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && input instanceof HTMLInputElement && input.type === 'number') {
      event.preventDefault(); event.stopPropagation(); commit(input);
    } else if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); restore(input);
    }
  });
  // Commit before a canvas pointerdown changes selection and repopulates the form.
  document.addEventListener('pointerdown', event => {
    const active = document.activeElement;
    if (isControl(active) && form.contains(active) && drafts.has(active)
      && event.target instanceof Node && !form.contains(event.target)) commit(active);
  }, true);
  form.onsubmit = event => event.preventDefault();
  return {
    isEditing:()=>drafts.size>0||composing.size>0,
    bindDesk(next:ControlDesk){desk=next;selectionEpoch++;shownIds=[];drafts.clear();composing.clear();},
    clear() { selectionEpoch++; shownIds = []; drafts.clear(); composing.clear(); },
    sync(selected: DeskObject | DeskObject[]) {
      const objects = Array.isArray(selected) ? selected : [selected];
      const ids = objects.map(o=>o.id);
      if (JSON.stringify(ids.slice().sort()) !== selectionKey()) { selectionEpoch++; drafts.clear(); composing.clear(); }
      shownIds = ids;
      const active = document.activeElement;
      const caret = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement && active.type !== 'number'
        ? { start: active.selectionStart, end: active.selectionEnd } : null;
      syncPropertySelection(form, objects, desk.snapshot());
      for (const [input, draft] of drafts) {
        if (input.disabled) { drafts.delete(input); continue; }
        input.value = draft.value;
      }
      if (caret && isControl(active) && drafts.has(active) && !(active instanceof HTMLSelectElement) && caret.start !== null && caret.end !== null) {
        active.setSelectionRange(caret.start, caret.end);
      }
    },
  };
}
