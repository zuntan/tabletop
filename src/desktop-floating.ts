import {native} from './desktop-host';
import {randomUuid} from './portable-crypto';
import {samePanelStamp,type PanelAction,type PanelPacket,type PanelRequest,type PanelStamp} from './desktop-panel-protocol';
import type {DesktopPanel,DockEdge} from './desktop-docks';

/** Main-window broker. A child has a view snapshot, never a Desk or an Undo stack. */
export function createDesktopFloating(hooks:{stamp:()=>Omit<PanelStamp,'selection'> & {selection:string};
  packet:()=>Omit<PanelPacket,'panel'|'instance'|'stamp'|'serial'|'edge'>;ready:()=>boolean;
  apply:(action:PanelAction,panel:DesktopPanel)=>unknown|Promise<unknown>;
  floated:(panel:DesktopPanel)=>void;docked:(panel:DesktopPanel,edge:DockEdge)=>void;edge:(panel:DesktopPanel)=>DockEdge;
  report:(error:unknown)=>void}){
 const api=native(),entries=new Map<DesktopPanel,{instance:string;edge:DockEdge;editing:boolean;opening:boolean;ready:boolean;signature:string;closingEdge?:DockEdge}>();
 let initialized=false,serial=0,inflight=false,selectionKey='',selectionEpoch=0,timer:ReturnType<typeof setTimeout>|undefined;
 function stamp(){const value=hooks.stamp();if(value.selection!==selectionKey){selectionKey=value.selection;selectionEpoch++;}return {...value,selection:`${selectionEpoch}:${value.selection}`};}
 function packet(panel:DesktopPanel):PanelPacket{const entry=entries.get(panel)!;return {...hooks.packet(),panel,instance:entry.instance,edge:entry.edge,stamp:stamp(),serial:++serial};}
 async function publish(panel:DesktopPanel,force=false){const entry=entries.get(panel);if(!entry?.ready)return;
  try{const state=packet(panel),signature=JSON.stringify({...state,serial:0});if(!force&&signature===entry.signature)return;
   await api.core.invoke('desktop_panel_publish',{panel,instance:entry.instance,payload:state});entry.signature=signature;
  }catch(error){hooks.report(error);}
 }

 function finishDock(panel:DesktopPanel,entry:NonNullable<ReturnType<typeof entries.get>>,edge:DockEdge){
  if(entries.get(panel)!==entry)return;entries.delete(panel);hooks.docked(panel,edge);refresh();
 }
 async function dock(panel:DesktopPanel,edge:DockEdge){const entry=entries.get(panel);if(!entry||entry.closingEdge)return;
  if(inflight)throw Error('Finish the current operation before closing the panel.');
  if(!['left','right',...(panel==='tools'?['top','bottom']:[])].includes(edge))throw Error('Invalid docking edge');
  entry.closingEdge=edge;
  try{await api.core.invoke('desktop_panel_close',{panel,instance:entry.instance,force:true});finishDock(panel,entry,edge);}
  catch(error){entry.closingEdge=undefined;throw error;}
 }

 async function request(value:PanelRequest){const entry=entries.get(value.panel);if(!entry||!entry.ready||entry.instance!==value.instance||entry.closingEdge)return;
  let result:unknown;
  try{
   if(value.deadline<Date.now())throw Error('This panel operation expired; no change was made.');
   if(value.action.kind==='editing'&&!value.action.value){entry.editing=false;result=null;}
   else if(value.action.kind==='dock') {await dock(value.panel,value.action.edge);return;}
   else{
    const current=stamp();const neutral=value.action.kind==='inspectorTab'||value.action.kind==='inspectorFilter'||value.action.kind==='search'||value.action.kind==='stampDate'||value.action.kind==='seriesChoice';
    if(neutral?value.stamp.session!==current.session||value.stamp.epoch!==current.epoch||value.stamp.generation!==current.generation:!samePanelStamp(value.stamp,current))throw Error('The desk or selection changed; no change was made.');
    if(value.action.kind==='editing'){if([...entries].some(([id,item])=>id!==value.panel&&item.editing))throw Error('Finish editing the other panel first.');entry.editing=true;result=null;}
    else{
     if(inflight||[...entries].some(([id,item])=>id!==value.panel&&item.editing)||(!hooks.ready()&&!(value.action.kind==='tool'&&value.action.name==='selection-mode')))throw Error('Finish the current operation first; no change was made.');
     inflight=true;try{result=await hooks.apply(value.action,value.panel);}finally{inflight=false;}
    }
   }
   await api.core.invoke('desktop_panel_reply',{panel:value.panel,instance:value.instance,id:value.id,result:{ok:true,state:packet(value.panel),value:result??null}});
  }catch(error){
   try{await api.core.invoke('desktop_panel_reply',{panel:value.panel,instance:value.instance,id:value.id,result:{ok:false,error:error instanceof Error?error.message:String(error),state:packet(value.panel)}});}catch{/* The panel was closed. */}
  }finally{refresh();}
 }
 function refresh(){stamp();if(timer)return;timer=setTimeout(()=>{timer=undefined;for(const panel of entries.keys())void publish(panel);},50);}
 return{
  refresh,editing:(panel:DesktopPanel)=>!!entries.get(panel)?.editing,working:()=>inflight,has:(panel:DesktopPanel)=>entries.has(panel),
  blocked:()=>inflight||[...entries.values()].some(entry=>entry.editing||entry.opening),
  async start(){
   await api.event.listen<{panel:DesktopPanel;instance:string}>('desktop-panel-ready',event=>{const e=entries.get(event.payload.panel);if(e?.instance===event.payload.instance){e.ready=true;void publish(event.payload.panel,true);}});
   await api.event.listen<PanelRequest>('desktop-panel-request',event=>{void request(event.payload);});
   await api.event.listen<{panel:DesktopPanel;instance:string}>('desktop-panel-closed',event=>{const e=entries.get(event.payload.panel);if(e?.instance!==event.payload.instance)return;finishDock(event.payload.panel,e,e.closingEdge??e.edge);});
   initialized=true;
  },
  async open(panel:DesktopPanel){
   if(!initialized||!hooks.ready())throw Error('The editor is not ready to move a panel.');
   if(entries.has(panel))return;
   const entry={instance:randomUuid(),edge:hooks.edge(panel),editing:false,opening:true,ready:false,signature:''};entries.set(panel,entry);
   try{await api.core.invoke('desktop_panel_open',{panel,instance:entry.instance,language:document.documentElement.lang});if(entries.get(panel)!==entry)return;entry.opening=false;hooks.floated(panel);refresh();}
   catch(error){if(entries.get(panel)===entry)entries.delete(panel);throw error;}
  },dock,
 };
}
