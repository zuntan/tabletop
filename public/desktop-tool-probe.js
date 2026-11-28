// No document, token or state copy lives in this experimental palette.
(async()=>{
  const {event,window:windows}=window.__TAURI__;
  const result=document.querySelector('#result');
  const send=action=>event.emitTo('main','desktop-tool-probe-action',{action});
  await event.listen('desktop-tool-probe-state',({payload})=>{
    document.querySelector('#probe-grid').setAttribute('aria-pressed',String(payload.grid));
    document.querySelector('#probe-sidebar').setAttribute('aria-pressed',String(payload.sidebar));
    result.textContent='机と状態を共有しています';
  });
  document.querySelector('#probe-grid').onclick=()=>send('grid');
  document.querySelector('#probe-sidebar').onclick=()=>send('sidebar');
  document.querySelector('#probe-close').onclick=()=>windows.getCurrentWindow().close();
  await send('read');
})().catch(error=>{document.querySelector('#result').textContent=String(error);});
