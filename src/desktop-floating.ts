import type {DesktopLayout} from './desktop-layout';
import {native} from './desktop-host';
import {randomUuid} from './portable-crypto';
import {samePanelStamp,type PanelAction,type PanelPacket,type PanelRequest,type PanelStamp} from './desktop-panel-protocol';
import type {DesktopPanel,DockEdge} from './desktop-docks';

/** Main-window broker. A child has a view snapshot, never a Desk or an Undo stack. */
export function createDesktopFloating(hooks:{stamp:()=>Omit<PanelStamp,'selection'> & {selection:string};
  packet:()=>Omit<PanelPacket,'panel'|'instance'|'stamp'|'serial'|'edge'|'members'|'groups'>;ready:()=>boolean;
  apply:(action:PanelAction,panel:DesktopPanel)=>unknown|Promise<unknown>;
  floated:(panel:DesktopPanel)=>void;docked:(panel:DesktopPanel,edge:DockEdge)=>void;edge:(panel:DesktopPanel)=>DockEdge;
  hidden:(panel:DesktopPanel)=>void;visibilityChanged?:()=>void;report:(error:unknown)=>void}){
 const api=native(),entries=new Map<DesktopPanel,{instance:string;edge:DockEdge;editing:boolean;opening:boolean;ready:boolean;signature:string;activeTab:string;closingEdge?:DockEdge}>();
 let initialized=false,serial=0,inflight=false,reconfiguring=false,selectionKey='',selectionEpoch=0,timer:ReturnType<typeof setTimeout>|undefined;
 function stamp(){const value=hooks.stamp();if(value.selection!==selectionKey){selectionKey=value.selection;selectionEpoch++;}return {...value,selection:`${selectionEpoch}:${value.selection}`};}
 function members(panel:DesktopPanel){const entry=entries.get(panel);return entry?[...entries].filter(([,e])=>e.instance===entry.instance).map(([id])=>id):[panel];}
 function setVisible(panel:DesktopPanel,tab:string){const group=members(panel),allowed=group.flatMap(id=>id==='inspector'?['inspector:properties','inspector:objects','inspector:history']:[id]);if(!allowed.includes(tab))throw Error('Invalid visible panel');for(const id of group)entries.get(id)!.activeTab=tab;hooks.visibilityChanged?.();}
 function groups(){return [...new Set([...entries.values()].map(e=>e.instance))].map(instance=>[...entries].filter(([,e])=>e.instance===instance).map(([id])=>id));}
 function packet(panel:DesktopPanel):PanelPacket{const entry=entries.get(panel)!;return {...hooks.packet(),panel,instance:entry.instance,edge:entry.edge,members:members(panel),groups:groups(),activeTab:entry.activeTab,stamp:stamp(),serial:++serial};}
 async function publish(panel:DesktopPanel,force=false){const entry=entries.get(panel);if(!entry?.ready)return;
  try{const state=packet(panel),signature=JSON.stringify({...state,serial:0});if(!force&&signature===entry.signature)return;
   await api.core.invoke('desktop_panel_publish',{panel,instance:entry.instance,payload:state});entry.signature=signature;
  }catch(error){hooks.report(error);}
 }

 function finishDock(panel:DesktopPanel,entry:NonNullable<ReturnType<typeof entries.get>>,edge:DockEdge){
  if(entries.get(panel)!==entry)return;entries.delete(panel);hooks.docked(panel,edge);refresh();
 }
 async function dock(panel:DesktopPanel,edge:DockEdge){const entry=entries.get(panel);if(!entry||entry.closingEdge)return;
  if(inflight||reconfiguring)throw Error('Finish the current operation before closing the panel.');
  if(!['left','right',...(panel==='tools'?['top','bottom']:[])].includes(edge))throw Error('Invalid docking edge');
  const group=members(panel);if(group.length>1){if(group.some(id=>id!==panel&&entries.get(id)?.editing))throw Error('Finish editing the other panel first.');reconfiguring=true;try{await retire(group);hooks.docked(panel,edge);await openMembers(group.filter(id=>id!==panel));}finally{reconfiguring=false;refresh();}return;}
  entry.closingEdge=edge;
  try{await api.core.invoke('desktop_panel_close',{panel,instance:entry.instance,force:true});finishDock(panel,entry,edge);}
  catch(error){entry.closingEdge=undefined;throw error;}
 }

 async function retire(group:DesktopPanel[]){
  const saved=group.map(id=>[id,entries.get(id)!] as const);for(const[,e]of saved)e.closingEdge=e.edge;
  try{await api.core.invoke('desktop_panel_close',{panel:group[0],instance:saved[0][1].instance,force:true});for(const[id,e]of saved)finishDock(id,e,e.edge);}
  catch(error){for(const[,e]of saved)e.closingEdge=undefined;throw error;}
 }
 async function openMembers(group:DesktopPanel[]){
  if(!group.length)return;if(!initialized||!hooks.ready())throw Error('The editor is not ready to move a panel.');
  if(group.some(panel=>entries.has(panel)))throw Error('Panel already open');
  const instance=randomUuid(),activeTab=group.includes('inspector')?'inspector:'+hooks.packet().inspectorTab:group[0];for(const panel of group)entries.set(panel,{instance,edge:hooks.edge(panel),editing:false,opening:true,ready:false,signature:'',activeTab});
  try{await api.core.invoke('desktop_panel_open',{panel:group[0],instance,members:group,language:document.documentElement.lang});for(const panel of group){const e=entries.get(panel);if(e?.instance===instance){e.opening=false;hooks.floated(panel);}}refresh();}
  catch(error){for(const panel of group)if(entries.get(panel)?.instance===instance)entries.delete(panel);throw error;}
 }
 async function regroup(panel:DesktopPanel,target?:DesktopPanel,detach=false){
  if(inflight||reconfiguring||[...entries.values()].some(e=>e.editing||e.opening)||!hooks.ready())throw Error('Finish editing before moving panels.');
  if(panel==='tools'||target==='tools'||panel===target)throw Error('Invalid panel group');
  const first=members(panel),second=target?members(target):[];
  if(target&&first.includes(target))return;
  const all=[...new Set([...first,...second])];
  reconfiguring=true;try{
  for(const group of [first,second])if(group.length&&entries.has(group[0]))await retire(group);
  if(detach){await openMembers(all.filter(id=>id!==panel));await openMembers([panel]);}
  else await openMembers(all);
  }finally{reconfiguring=false;refresh();}
 }
 async function request(value:PanelRequest){const entry=entries.get(value.panel);if(!entry||!entry.ready||entry.instance!==value.instance||entry.closingEdge)return;
  let result:unknown;
  try{
   if(reconfiguring)throw Error('Panel placement is changing.');
   if(['group','detach','dockGroup','hide'].includes(value.action.kind)&&!samePanelStamp(value.stamp,stamp()))throw Error('The desk or selection changed; no change was made.');
   if(value.deadline<Date.now())throw Error('This panel operation expired; no change was made.');
   if(value.action.kind==='editing'&&!value.action.value){entry.editing=false;result=null;}
   else if(value.action.kind==='view'){
    const current=stamp();if(value.stamp.session!==current.session||value.stamp.epoch!==current.epoch||value.stamp.generation!==current.generation)throw Error('The desk changed');
    setVisible(value.panel,value.action.tab);
    if(value.action.tab.startsWith('inspector:'))await hooks.apply({kind:'inspectorTab',tab:value.action.tab.split(':')[1] as 'properties'},'inspector');
    result=null;
   }
   else if(value.action.kind==='dock') {await dock(value.panel,value.action.edge);return;}
   else if(value.action.kind==='hide'){if(entry.editing)throw Error('Finish editing first.');await dock(value.panel,entry.edge);hooks.hidden(value.panel);return;}
   else if(value.action.kind==='dockGroup'){if([...entries.values()].some(e=>e.editing)||inflight)throw Error('Finish editing first.');reconfiguring=true;try{await retire(members(value.panel));}finally{reconfiguring=false;}return;}
   else if(value.action.kind==='group'){await regroup(value.panel,value.action.target);return;}
   else if(value.action.kind==='detach'){await regroup(value.panel,undefined,true);return;}
   else{
    const current=stamp();const neutral=value.action.kind==='inspectorTab'||value.action.kind==='inspectorFilter'||value.action.kind==='search'||value.action.kind==='stampDate'||value.action.kind==='seriesChoice';
    if(neutral?value.stamp.session!==current.session||value.stamp.epoch!==current.epoch||value.stamp.generation!==current.generation:!samePanelStamp(value.stamp,current))throw Error('The desk or selection changed; no change was made.');
    if(value.action.kind==='editing'){if(!hooks.ready())throw Error('Finish the current operation before editing the panel.');if([...entries].some(([id,item])=>id!==value.panel&&item.editing))throw Error('Finish editing the other panel first.');entry.editing=true;result=null;}
    else{
     if(inflight||reconfiguring||[...entries].some(([id,item])=>id!==value.panel&&item.editing)||(!hooks.ready()&&!(value.action.kind==='tool'&&value.action.name==='selection-mode')))throw Error('Finish the current operation first; no change was made.');
     inflight=true;try{result=await hooks.apply(value.action,value.panel);}finally{inflight=false;}
    }
   }
   await api.core.invoke('desktop_panel_reply',{panel:value.panel,instance:value.instance,id:value.id,result:{ok:true,state:packet(value.panel),value:result??null}});
  }catch(error){
   if(!entries.has(value.panel))hooks.report(error);
   try{await api.core.invoke('desktop_panel_reply',{panel:value.panel,instance:value.instance,id:value.id,result:{ok:false,error:error instanceof Error?error.message:String(error),state:packet(value.panel)}});}catch{/* The panel was closed. */}
  }finally{refresh();}
 }
 function refresh(){stamp();if(timer)return;timer=setTimeout(()=>{timer=undefined;for(const panel of entries.keys())void publish(panel);},50);}
 return{
  snapshot:()=>groups().map(members=>({members,activeTab:entries.get(members[0])!.activeTab})),
  async restore(saved:DesktopLayout['groups']){
    for(const {members,activeTab} of saved){
      try{
        await openMembers(members);
        if(activeTab&&members.includes(activeTab.split(':')[0] as DesktopPanel)){
          setVisible(members[0],activeTab);
          if(activeTab.startsWith('inspector:'))await hooks.apply({kind:'inspectorTab',tab:activeTab.split(':')[1] as 'properties'},'inspector');
          refresh();
        }
      }catch(error){hooks.report(error);}
    }
  },
  refresh,editing:(panel:DesktopPanel)=>!!entries.get(panel)?.editing,working:()=>inflight||reconfiguring,has:(panel:DesktopPanel)=>entries.has(panel),visible:(panel:DesktopPanel)=>entries.get(panel)?.activeTab.split(':')[0]===panel,
  blocked:()=>inflight||reconfiguring||[...entries.values()].some(entry=>entry.editing||entry.opening),
  async start(){
   await api.event.listen<{panel:DesktopPanel;instance:string}>('desktop-panel-ready',event=>{const e=entries.get(event.payload.panel);if(e?.instance===event.payload.instance){e.ready=true;void publish(event.payload.panel,true);}});
   await api.event.listen<PanelRequest>('desktop-panel-request',event=>{void request(event.payload);});
   await api.event.listen<{panel:DesktopPanel;instance:string}>('desktop-panel-closed',event=>{const e=entries.get(event.payload.panel);if(e?.instance!==event.payload.instance)return;finishDock(event.payload.panel,e,e.closingEdge??e.edge);});
   initialized=true;
  },
  async show(panel:DesktopPanel,sub='properties'){
   const entry=entries.get(panel);if(!entry)return;
   const tab=panel==='inspector'?'inspector:'+sub:panel;if(entry.activeTab!==tab){if(inflight||reconfiguring||members(panel).some(id=>entries.get(id)?.editing))throw Error('Finish editing before switching panels');setVisible(panel,tab);refresh();}
   await api.core.invoke('desktop_panel_focus',{panel,instance:entry.instance});
  },
  async open(panel:DesktopPanel){if(entries.has(panel))return;await openMembers([panel]);},dock,

 };
}
