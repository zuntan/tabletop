import {runFileCommand,type FileCommand,type FileHooks} from './desktop-agent-files';
import {desktopTheme,setDesktopTheme,type Visual} from './desktop-preferences';
import {native} from './desktop-host';
import {tr,type Item} from './desktop-menu';
import type {Request} from './model';
import type {DeskSessions} from './desk-sessions';
import {t} from './i18n';
import {createIcon} from './icons';

export type Agent={code:string;name:string;ip:string;lan:boolean;tls:boolean;previousCode?:string;restoreDesks?:string[]};
const caption=(agent:Agent)=>[agent.name,'['+agent.code+']'].filter(Boolean).join(' ');
// The native Command enum limits this channel to desk operations.
type DeskCommand = Extract<Request,{method:
  'summary'|'list'|'get'|'state'|'settings'|'changes'|'selection'|'context'|
  'execute'|'undo'|'redo'|'select'|'point'|'lock'|'fit'|'camera_get'|'camera_move'|
  'pin_fit'|'wayfinder_start'|'text_measure'|'text_selection_read'|'text_select'|
  'text_list_read'|'text_list_get'|'text_list_set'}>;
type ThemeCommand = {method:'ui_get'} | {method:'ui_set';theme:Visual['theme']};
type Assignment = {lan:boolean;code:string;generation:string;request:(DeskCommand|FileCommand|ThemeCommand) & {deskId?:string}};
export function desktopAgents(sessions:DeskSessions,button:HTMLButtonElement,open:()=>void,canAssign:()=>boolean,hooks:FileHooks & {refreshPanels():void},report:(e:unknown)=>void){
 const api=native();
 const label=document.createElement('span'),badgeCode=document.createElement('span');
 button.replaceChildren(label,badgeCode,createIcon('chevron-down',12));
 let pending=0;
 const agents=new Map<string,Agent>();
 const owners=new Map<string,string>();
 // Retain only the generation of each still-open tab. A reassignment, explicit
 // unassignment or document replacement invalidates its old claim.
 const suspended=new Map<string,string>();
 const current=()=>sessions.active.desk.documentGeneration;
 const desks=()=>sessions.all().map(({desk})=>({id:desk.documentGeneration,deskId:desk.deskId,name:desk.summary().name||t('creation:untitled')}));
 function refresh(){
   const code=owners.get(current());
   const agent=code?agents.get(code):undefined;
   button.classList.toggle('connected',!!agent);
   button.title=agent?caption(agent):t('desktop:aiDisconnected');
   label.textContent=agent?agent.name:button.title;
   badgeCode.textContent=agent?(agent.name?' ':'')+'['+agent.code+']':'';
 }
 function canReuseTab(code?:string){
   const id=current(),owner=owners.get(id),desk=sessions.active.desk;
   if(suspended.has(id)||(owner&&owner!==code)||desk.revision!==0||desk.filePath)return false;
   const {name,count}=desk.summary();
   return !name&&count===0;
 }
 function list(){return [...agents.values()].map(a=>({...a,desks:desks().filter(d=>owners.get(d.id)===a.code).map(d=>d.name+'  ['+d.deskId+']')}));}
 function items():Item[]{
   const id=current(),owner=owners.get(id);
   const assign=(code?:string)=>{
    if(!canAssign()||id!==current()||code&&!agents.has(code))throw Error(t('files:desktopSwitchBusy'));
    suspended.delete(id);
    if(code)owners.set(id,code);else owners.delete(id);
    refresh();
   };
   return [{text:tr('割り当てなし','Unassigned'),checked:!owner,action:()=>assign()},
    ...[...agents.values()].map(a=>({text:caption(a),checked:owner===a.code,action:()=>assign(a.code)})),null,
    {text:t('desktop:aiManagement')+'…',action:open}];
 }
 async function start(approve:(agent:Agent)=>Promise<boolean>,expired:(code:string)=>void){
   await api.event.listen<Agent>('agent-request',({payload})=>{
    if(payload.previousCode){
      payload.restoreDesks=desks().filter(d=>suspended.get(d.id)===payload.previousCode&&!owners.has(d.id))
        .map(d=>d.name+'  ['+d.deskId+']');
    }
    void approve(payload).then(async shown=>{
      await api.core.invoke('agent_reply',{code:payload.code,decision:shown?'shown':'busy'});
    }).catch(report);
   });
   await api.event.listen<Agent>('agent-connected',({payload})=>{
    agents.set(payload.code,payload);
    if(payload.previousCode){
      for(const d of desks()){
        if(suspended.get(d.id)!==payload.previousCode)continue;
        suspended.delete(d.id);
        if(!owners.has(d.id))owners.set(d.id,payload.code);
      }
    }
    refresh();
   });
   await api.event.listen<{code:string;resumable:boolean}>('agent-gone',({payload:{code,resumable}})=>{
    agents.delete(code);
    const live=new Set(desks().map(d=>d.id));
    for(const id of suspended.keys())if(!live.has(id))suspended.delete(id);
    for(const [id,owner] of owners)if(owner===code){
      owners.delete(id);
      if(resumable&&live.has(id))suspended.set(id,code);
    }
    refresh();expired(code);
   });
   const reply=(id:number,response:unknown)=>api.core.invoke('agent_editor_reply',{id,response});
   await api.event.listen<{code:string;id:number}>('agent-list',({payload:{code,id}})=>{
    const assigned=desks().filter(d=>agents.has(code)&&owners.get(d.id)===code)
      .map(({id:generation,deskId,name})=>({generation,deskId,name}));
    void reply(id,assigned).catch(report);
   });
   let fileBusy=false;
   async function run(id:number){
    let response;
    try{
      const {code,generation,request,lan}=await api.core.invoke<Assignment>('agent_take',{id});
      const {deskId,...operation}=request;
      const opening=operation.method==='open'||operation.method==='import';
      const target=opening?sessions.active:sessions.all().find(({desk})=>desk.documentGeneration===generation&&desk.deskId===deskId);
      if(!target||!agents.has(code)||(!opening&&owners.get(generation)!==code))throw Error('Desk assignment changed');
      if(fileBusy||!canAssign())throw Error('Tabletop is busy. No change was made.');
      switch(operation.method){
        case 'ui_get':case 'ui_set':{
          if(target!==sessions.active)throw Error('Target desk is not active');
          hooks.allowed(operation.method);
          if(operation.method==='ui_set'){
            response={result:await setDesktopTheme(operation.theme)};
            hooks.refreshPanels();
          }else response={result:desktopTheme()};
          break;
        }
        case 'open':case 'import':case 'export':case 'load':case 'save':case 'asset_read':case 'asset_import':case 'pdf':case 'raster':{
          if(target!==sessions.active)throw Error('Target desk is not active');
          const {revision,documentGeneration,filePath}=target.desk;
          const check=async()=>{
            await api.core.invoke('agent_check',{id});
            if(!agents.has(code)||(!opening&&owners.get(generation)!==code)||sessions.active!==target||
              target.desk.documentGeneration!==documentGeneration||target.desk.revision!==revision||
              target.desk.filePath!==filePath||!canAssign())throw Error('Desk or assignment changed, or editor busy');
          };
          fileBusy=true;
          try{
            response={result:await runFileCommand(operation,sessions,hooks,check,lan,id,()=>canReuseTab(code))};
            if((opening||operation.method==='load')&&agents.has(code)){
              if(target.desk.documentGeneration!==documentGeneration)owners.delete(documentGeneration);
              owners.set(current(),code);
              refresh();
            }
          }finally{fileBusy=false;}
          break;
        }
        default:response={result:await hooks.execute(target,operation)};
      }
    }catch(e){response={error:e instanceof Error?e.message:String(e)};}
    await reply(id,response);
   }
   await api.event.listen<{id:number}>('agent-command',({payload})=>{
     pending++;
     void run(payload.id).catch(report).finally(()=>{pending--;});
   });
 }
 return {refresh,items,list,start,canReuseTab,working:()=>pending>0};
}
