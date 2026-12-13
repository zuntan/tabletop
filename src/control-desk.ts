import type {Desk} from './model';
/** Read-only editor data used by both docked and floating views. No second document or Undo stack. */
export type ControlDesk=Pick<Desk,'get'|'snapshot'|'selected'|'settingsSnapshot'|'listSettings'|'revision'>;
