// Injected explicitly by desktop-window-probe.mjs in a disposable debug window.
// Keep this experiment outside the shared editor implementation.
async function attachDesktopToolProbe(){
const native=window.__TAURI__,app=document.querySelector('#app');
if(!window.__toolProbe){
  const publish=()=>native.event.emitTo('tool-probe','desktop-tool-probe-state',{
    grid:document.querySelector('#grid-snap').getAttribute('aria-pressed')==='true',
    sidebar:!app.classList.contains('sidebar-hidden')
  });
  const unlisten=await native.event.listen('desktop-tool-probe-action',async({payload})=>{
    if(payload?.action==='grid')document.querySelector('#grid-snap').click();
    else if(payload?.action==='sidebar')document.querySelector('#sidebar-toggle').click();
    else if(payload?.action!=='read')return;
    await publish();
  });
  const observer=new MutationObserver(()=>{void publish();});
  observer.observe(app,{attributes:true,attributeFilter:['class']});
  observer.observe(document.querySelector('#grid-snap'),{attributes:true,attributeFilter:['aria-pressed']});
  window.__toolProbe={unlisten,observer};
}
await native.core.invoke('desktop_probe_window');
return {opened:true};
}
