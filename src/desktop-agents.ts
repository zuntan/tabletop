import {preferences} from './desktop-preferences';
import {native} from './desktop-host';
import {tr,type Item} from './desktop-menu';
import type {Request} from './model';
import type {DeskSession,DeskSessions} from './desk-sessions';
import {t} from './i18n';

export type Agent={code:string;name:string};
const caption=(agent:Agent)=>[agent.name,agent.code].filter(Boolean).join('  ');
// The native Command enum limits this channel to desk operations.
type DeskCommand = Extract<Request,{method:
  'summary'|'list'|'get'|'state'|'settings'|'changes'|'selection'|'context'|
  'execute'|'undo'|'redo'|'select'|'point'|'lock'|'fit'|'camera_get'|'camera_move'|
  'pin_fit'|'wayfinder_start'|'text_measure'|'text_selection_read'|'text_select'|
  'text_list_read'|'text_list_get'|'text_list_set'}>;
type Assignment = {code:string;generation:string;request:DeskCommand & {deskId:string}};
export function desktopAgents(sessions:DeskSessions,button:HTMLButtonElement,open:()=>void,canAssign:()=>boolean,execute:(target:DeskSession,request:DeskCommand)=>Promise<unknown>,report:(e:unknown)=>void){
 const api=native();
 let offline=true;
 const agents=new Map<string,Agent>();
 const owners=new Map<string,string>();
 const current=()=>sessions.active.desk.documentGeneration;
 const desks=()=>sessions.all().map(({desk})=>({id:desk.documentGeneration,deskId:desk.deskId,name:desk.summary().name||t('creation:untitled')}));
 function refresh(){
   const code=owners.get(current());
   const agent=code?agents.get(code):undefined;
   button.title=agent?caption(agent):t('desktop:aiDisconnected');
   button.textContent=button.title+'  ﹀';
 }
 function list(){return [...agents.values()].map(a=>({...a,desks:desks().filter(d=>owners.get(d.id)===a.code).map(d=>d.name+'  ['+d.deskId+']')}));}
 function items():Item[]{
   const id=current(),owner=owners.get(id);
   const assign=(code?:string)=>{
    if(!canAssign()||id!==current()||code&&!agents.has(code))throw Error(t('files:desktopSwitchBusy'));
    if(code)owners.set(id,code);else owners.delete(id);
    refresh();
   };
   return [{text:tr('割り当てなし','Unassigned'),checked:!owner,action:()=>assign()},
    ...[...agents.values()].map(a=>({text:caption(a),checked:owner===a.code,action:()=>assign(a.code)})),null,
    {text:t('desktop:aiManagement')+'…',action:open}];
 }
 async function start(approve:(agent:Agent)=>Promise<boolean>,expired:(code:string)=>void){
   await api.event.listen<Agent>('agent-request',({payload})=>{
    void approve(payload).then(async shown=>{
      await api.core.invoke('agent_reply',{code:payload.code,decision:shown?'shown':'busy'});
    }).catch(report);
   });
   await api.event.listen<Agent>('agent-connected',({payload})=>{agents.set(payload.code,payload);refresh();});
   await api.event.listen<string>('agent-gone',({payload})=>{
    agents.delete(payload);
    for(const [id,code] of owners)if(code===payload)owners.delete(id);
    refresh();expired(payload);
   });
   const reply=(id:number,response:unknown)=>api.core.invoke('agent_editor_reply',{id,response});
   await api.event.listen<{code:string;id:number}>('agent-list',({payload:{code,id}})=>{
    const assigned=desks().filter(d=>agents.has(code)&&owners.get(d.id)===code)
      .map(({id:generation,deskId,name})=>({generation,deskId,name}));
    void reply(id,assigned).catch(report);
   });
   async function run(id:number){
    let response;
    try{
      const {code,generation,request}=await api.core.invoke<Assignment>('agent_take',{id});
      const {deskId,...operation}=request;
      // No await between ownership verification and synchronous dispatch.
      const target=sessions.all().find(({desk})=>desk.documentGeneration===generation&&desk.deskId===deskId);
      if(!target||!agents.has(code)||owners.get(generation)!==code)throw Error('Desk assignment changed');
      if(!canAssign())throw Error('Tabletop is busy. No change was made.');
      response={result:await execute(target,operation)};
    }catch(e){response={error:e instanceof Error?e.message:String(e)};}
    await reply(id,response);
   }
   await api.event.listen<{id:number}>('agent-command',({payload})=>{void run(payload.id).catch(report);});
   try{await api.core.invoke('agent_listen',{port:preferences().port});offline=false;}
   catch(e){throw Error(String(e)+tr('　アプリの設定で待受ポートを変更してください。',' Change the listening port in App settings.'));}
 }
 return {refresh,items,list,start,offline:()=>offline,ready:()=>{offline=false;}};
}
