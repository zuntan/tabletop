/** Native shell adapter only. Documents, validation and rendering stay shared. */
type NativeApi = {
  core: { invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> };
  event: { listen<T>(event: string, callback: (event: { payload: T }) => void): Promise<() => void> };
};
function api(): NativeApi {
  const native = (window as Window & { __TAURI__?: NativeApi }).__TAURI__;
  if (!native) throw new Error('This build requires Tabletop Desktop');
  return native;
}
export async function desktopFileRequest(request: unknown): Promise<any> {
  try { return await api().core.invoke('desktop_file', { request }); }
  catch(error) {throw error instanceof Error?error:new Error(String(error));}
}
let saveDirectory='';
export function desktopSuggestedPath(value:string){
  return saveDirectory&&!/^(\/|[a-zA-Z]:[\\/])/.test(value)?saveDirectory.replace(/[\\/]$/,'')+'/'+value:value;
}
export async function startDesktopHost(options: {
  request: (request: unknown) => Promise<unknown>;
  close: () => Promise<boolean>;
  ready: (deskId: string) => void;
  report: (message: string) => void;
}) {
  const native = api();
  await native.event.listen<{ id: string; request: unknown }>('desktop-request', event => {
    const { id, request } = event.payload;
    void options.request(request).then(
      result => native.core.invoke('desktop_reply', { id, result }),
      error => native.core.invoke('desktop_reply', { id, error: error instanceof Error ? error.message : String(error) }),
    ).catch(error => options.report(String(error)));
  });
  let closing = false;
  await native.event.listen('desktop-close-requested', () => {
    if (closing) return;
    closing = true;
    void options.close().then(approved => approved && native.core.invoke('desktop_close'))
      .catch(error => options.report(String(error))).finally(() => { closing = false; });
  });
  const info = await native.core.invoke<{ deskId: string; saveDirectory: string }>('desktop_ready');
  saveDirectory=info.saveDirectory;
  options.ready(info.deskId);
}
