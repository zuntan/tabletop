import type { DeskSession } from './desk-sessions';
import { dispatch, type Request } from './model';
import { pointedMove, type MoveFlight } from './object-move-animation';

type Bridges = Parameters<typeof dispatch> extends [unknown, unknown, ...infer T] ? T : never;

/** Shared controls can only be used while bound to the target document. */
export interface RequestEditor {
  active(): DeskSession;
  prepare(method: Request['method']): void;
  bridges: Bridges;
  changed(): void;
  saveFonts(): void;
  fit(ids: string[], durationMs?: number): Promise<void> | void;
  canAnimate(): boolean;
  animate(flight: MoveFlight): Promise<'completed' | 'interrupted'>;
  refresh(request: Request, animated: boolean): void;
  report(error: unknown): void;
}

/** No wire IDs, archive decoding or transport-specific responses here.
 * The caller keeps the editor bound for the entire request, including animation.
 */
export async function executeDeskRequest(target: DeskSession, request: Request, editor: RequestEditor): Promise<unknown> {
  if (editor.active() !== target) {
    // Background reads must not bind shared controls, refresh the foreground
    // or use its canvas. The UI theme is application-wide.
    switch (request.method) {
      case 'summary': case 'list': case 'get': case 'state':
      case 'settings': case 'changes': case 'selection': case 'context':
        return dispatch(target.desk, request, undefined, undefined, editor.bridges[2]);
      default: throw Error('Target desk is not active');
    }
  }
  const {desk} = target;
  editor.prepare(request.method);
  const before = request.method === 'execute' ? desk.snapshot() : null;
  const revision = desk.revision;
  let result = dispatch(desk, request, ...editor.bridges);
  let animated = false;
  let flight: MoveFlight | null = null;
  // Never report a committed edit as failed because its presentation failed.
  try {
    if (desk.revision !== revision) editor.changed();
    if (request.method === 'execute' && request.operations.some(op => op.kind === 'fonts_update')) editor.saveFonts();
    if (request.method === 'execute' && before && request.actor !== 'human' && editor.canAnimate()) {
      flight = pointedMove(before, desk.snapshot(), desk.pointed(), request.operations, request.durationMs);
      if (flight) {
        const status = await editor.animate(flight);
        animated = true;
        result = { ...(result as object), animation: {status, durationMs:flight.durationMs, ids:flight.ids} };
      }
    }
  } catch (error) {
    if (flight) result = { ...(result as object), animation: {status:'interrupted', durationMs:flight.durationMs, ids:flight.ids} };
    editor.report(error);
  }
  if (request.method === 'fit') {
    const ids = desk.pointed();
    await editor.fit(ids, request.durationMs);
    result = {ids, scope:ids.length ? 'selection' : 'all', camera:{...target.camera}};
  } else if (result instanceof Promise) {
    result = await result;
  }
  try { editor.refresh(request, animated); } catch (error) { editor.report(error); }
  return result;
}
