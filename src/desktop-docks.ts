import type {DesktopLayout} from './desktop-layout';
import {createPlacementMenu,createPlacementList} from './panel-placement-menu';
import './panel-placement-menu.css';
import {createPanelTabs} from './panel-tabs';
import {createIcon} from './icons';
import {t,languageChangeEvent} from './i18n';
import type {UiKey} from './i18n/dom';

export type DesktopPanel='tools'|'inspector'|'alignment'|'search';
export type DockEdge='top'|'bottom'|'left'|'right';
/** This layout owns chrome only. Moving a dock never recreates an editor or its state. */
export function createDesktopDocks(app:HTMLElement, hooks:{canMove:()=>boolean;float?:(panel:DesktopPanel)=>Promise<void>;report:(error:unknown)=>void;recover?:(panel:DesktopPanel,edge:DockEdge)=>Promise<void>}){
  const main=app.querySelector<HTMLElement>('main')!,workspace=app.querySelector<HTMLElement>('#workspace')!;
  const edges={} as Record<DockEdge,HTMLElement>;
  for(const edge of ['top','bottom','left','right'] as const){const slot=document.createElement('div');slot.className=`desktop-dock-edge desktop-dock-${edge}`;main.append(slot);edges[edge]=slot;}
  workspace.style.gridArea='workspace';
  const menu=document.createElement('div');menu.id='desktop-panels-menu';menu.popover='auto';
  app.append(menu);const cascade=createPlacementMenu(menu);let menuAnchor:HTMLElement=menu;
  const stacks=new Map<DockEdge,{node:HTMLElement;tabs:ReturnType<typeof createPanelTabs>;active:string}>();
  const frames=new Map<DesktopPanel,{frame:HTMLElement;body:HTMLElement;select:HTMLSelectElement;edge:DockEdge;floating:boolean;concealed:boolean;restoreFloating:boolean}>();
  const tools=app.querySelector<HTMLElement>('nav')!,inspector=app.querySelector<HTMLElement>('#sidebar')!;
  function choose(edge:DockEdge,id:string){if(!hooks.canMove())return;const stack=stacks.get(edge)!;stack.active=id;const panel=id.split(':')[0] as DesktopPanel;if(panel==='inspector')app.querySelector<HTMLButtonElement>('#tab-'+id.split(':')[1])?.click();syncTabs();app.dispatchEvent(new Event('sidebar-change'));}
  for(const edge of ['left','right'] as const){const node=document.createElement('section');node.className='desktop-panel-stack';const tabs=createPanelTabs(id=>choose(edge,id));const heading=document.createElement('div');heading.className='desktop-panel-group-heading';const options=document.createElement('button');options.type='button';options.className='desktop-panel-options';options.dataset.dockMenuEdge=edge;options.append(createIcon('chevron-down',12));options.popoverTargetElement=menu;options.addEventListener('click',()=>{menuAnchor=options;});heading.append(tabs.node,options);node.append(heading);edges[edge].append(node);stacks.set(edge,{node,tabs,active:'inspector:properties'});}
  function syncTabs(){for(const[edge,stack]of stacks){const ids=[...frames].filter(([id,e])=>id!=='tools'&&!e.floating&&!e.frame.hidden&&e.edge===edge).map(([id])=>id);const items=ids.flatMap(panel=>panel==='inspector'?['properties','objects','history'].map(sub=>({id:'inspector:'+sub,label:t(`controls:tabs.${sub}` as 'controls:tabs.properties')})):[{id:panel,label:t(`desktop:${panel}` as 'desktop:search')}]);if(!items.some(item=>item.id===stack.active))stack.active=items[0]?.id??'';if(stack.active.startsWith('inspector:'))stack.active='inspector:'+(inspector.querySelector('.sidebar-tabs [aria-selected=true]')?.id.slice(4)??'properties');stack.tabs.update(items,stack.active);stack.node.hidden=!ids.length;for(const[id,e]of frames)if(id!=='tools'&&e.edge===edge)e.frame.dataset.tabHidden=String(id!==stack.active.split(':')[0]);}}

  for(const [id,body,edge] of [['tools',tools,'top'],['inspector',inspector,'right'],['alignment',app.querySelector<HTMLElement>('#panel-alignment')!,'right'],['search',app.querySelector<HTMLElement>('#panel-search')!,'right']] as const){
    const frame=document.createElement('section');frame.className='desktop-dock-panel';frame.dataset.panel=id;
    const bar=document.createElement('div');bar.className='desktop-dock-heading';bar.addEventListener('keydown',event=>event.stopPropagation());
    const title=document.createElement('button');title.type='button';title.className='desktop-dock-title';title.dataset.desktopLabel=id;
    title.setAttribute('aria-expanded',String(id==='tools'||id==='inspector'));
    frame.classList.toggle('desktop-dock-collapsed',false);
    title.onclick=()=>{const collapsed=frame.classList.toggle('desktop-dock-collapsed');title.setAttribute('aria-expanded',String(!collapsed));update();};
    const select=document.createElement('select');select.className='desktop-dock-placement';select.dataset.panelPlacement=id;
    for(const value of id==='tools'?['top','bottom','left','right','float']:['left','right','float']){
      const option=document.createElement('option');option.value=value;option.dataset.desktopLabel=value;if(value==='float'&&!hooks.float){option.disabled=true;option.dataset.desktopLabel='floatPending';}select.append(option);
    }
    select.value=edge;
    select.hidden=true;select.tabIndex=-1;
    bar.append(title,select);
    if(id==='tools'){
      const button=document.createElement('button');button.type='button';button.className='desktop-panel-options';button.id='desktop-tools-placement';button.append(createIcon('chevron-down',12));button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','desktop-tools-menu');button.dataset.desktopPlacement='';
      const list=document.createElement('div');list.id='desktop-tools-menu';list.popover='auto';const placement=createPlacementList(list);button.popoverTargetElement=list;bar.append(button);app.append(list);
      list.addEventListener('beforetoggle',event=>{if((event as ToggleEvent).newState!=='open')return;const entry=frames.get('tools')!;placement.setOptions([...['top','bottom','left','right','float'].map(value=>({id:value,label:t(`desktop:${value}` as 'desktop:left'),selected:(entry.floating?'float':entry.edge)===value,disabled:value==='float'&&!hooks.float,action:()=>{select.value=value;select.dispatchEvent(new Event('change'));}})),{id:'hide',label:t('desktop:hide'),action:()=>hide('tools')}]);placement.position(button);});
      list.addEventListener('toggle',()=>button.setAttribute('aria-expanded',String(list.matches(':popover-open'))));
    }
    frame.append(bar,body);edges[edge].append(frame);body.hidden=false;
    frames.set(id,{frame,body,select,edge,floating:false,concealed:false,restoreFloating:false});
    select.onchange=()=>{const entry=frames.get(id)!;const value=select.value;
      if(entry.floating&&value!=='float'&&hooks.recover){void hooks.recover(id,value as DockEdge).catch(hooks.report);return;}
      if(!hooks.canMove()){select.value=entry.floating?'float':entry.edge;return;}
      if(value==='float'&&hooks.float)void hooks.float(id).catch(error=>{select.value=entry.edge;hooks.report(error);});
      else if(['left','right',...(id==='tools'?['top','bottom']:[])].includes(value))dock(id,value as DockEdge);else select.value=entry.edge;
    };
  }
  function dock(id:DesktopPanel,edge:DockEdge){
    const entry=frames.get(id)!;entry.edge=edge;entry.floating=false;entry.concealed=false;entry.restoreFloating=false;entry.frame.hidden=false;entry.select.value=edge;if(id==='inspector')entry.body.hidden=false;
    if(id==='tools'){
      const title=entry.frame.querySelector<HTMLButtonElement>('.desktop-dock-title')!;
      const side=edge==='left'||edge==='right';title.hidden=false;title.disabled=side;
      if(side){entry.frame.classList.remove('desktop-dock-collapsed');title.setAttribute('aria-expanded','true');}
    }
    if(id==='tools')edges[edge].prepend(entry.frame);else stacks.get(edge)!.node.append(entry.frame);entry.frame.dataset.edge=edge;if(id!=='tools')stacks.get(edge)!.active=id==='inspector'?'inspector:properties':id;update();
  }
  function update(){
    syncTabs();
    for(const [edge,node]of Object.entries(edges))node.hidden=![...node.children].some(child=>!(child as HTMLElement).hidden);
    for(const edge of ['left','right'] as const){const slot=edges[edge];const inspector=!stacks.get(edge)!.node.hidden;
      main.style.setProperty(`--desktop-${edge}`,slot.hidden?'0px':inspector?'296px':'148px');
    }
    app.dispatchEvent(new Event('sidebar-change'));
  }
  function menuView(){cascade.setItems((['inspector','alignment','search'] as const).filter(id=>{const edge=menuAnchor.dataset.dockMenuEdge;if(!edge)return true;const entry=frames.get(id)!;return entry.edge===edge&&!entry.floating&&!entry.frame.hidden;}).map(id=>{const entry=frames.get(id)!;return {id,label:t(`desktop:${id}`),options:[...['left','right','float'].map(value=>({id:value,label:t(`desktop:${value}` as 'desktop:left'),selected:(entry.floating?'float':entry.edge)===value,disabled:value==='float'&&!hooks.float,action:()=>{entry.select.value=value;entry.select.dispatchEvent(new Event('change'));}})),{id:'hide',label:t('desktop:hide'),action:()=>hide(id)}]};}));cascade.position(menuAnchor);}

  menu.addEventListener('beforetoggle',event=>{if((event as ToggleEvent).newState==='open')menuView();});
  function translate(){
    for(const node of main.querySelectorAll<HTMLElement>('[data-desktop-label]'))node.textContent=t(`desktop:${node.dataset.desktopLabel}` as UiKey);
    for(const entry of frames.values())entry.select.setAttribute('aria-label',t('desktop:dock'));
    for(const node of main.querySelectorAll<HTMLElement>('[data-desktop-placement],[data-dock-menu-edge]')){
      node.title=t(node.hasAttribute('data-dock-menu-edge')?'desktop:panels':'desktop:dock');
      node.setAttribute('aria-label',node.title);
    }
    syncTabs();
  }
  // The inspector's existing show/hide control remains usable.
  new MutationObserver(()=>{const entry=frames.get('inspector')!;if(!entry.floating){entry.frame.hidden=entry.concealed||entry.body.hidden;update();}}).observe(inspector,{attributes:true,attributeFilter:['hidden']});
  for(const[id,entry]of frames)dock(id,entry.edge);
  stacks.get('right')!.active='inspector:properties';syncTabs();
  app.addEventListener('sidebar-change',()=>syncTabs());
  app.addEventListener('desktop-show-panel',event=>{const id=(event as CustomEvent<DesktopPanel>).detail;const entry=frames.get(id);if(entry){if(entry.concealed){void show(id).catch(hooks.report);return;}if(id!=='tools')stacks.get(entry.edge)!.active=id==='inspector'?'inspector:properties':id;entry.frame.classList.remove('desktop-dock-collapsed');entry.frame.querySelector('.desktop-dock-title')?.setAttribute('aria-expanded','true');update();}});
  translate();document.addEventListener(languageChangeEvent,translate);
  function hide(id:DesktopPanel,wasFloating=false){
    if(!hooks.canMove())return;
    const entry=frames.get(id)!;entry.concealed=true;entry.restoreFloating=wasFloating;entry.frame.hidden=true;update();
  }
  async function show(id:DesktopPanel){
    if(!hooks.canMove())return;
    const entry=frames.get(id)!;if(!entry.concealed)return;
    if(entry.restoreFloating&&hooks.float){await hooks.float(id);entry.concealed=false;entry.restoreFloating=false;}
    else{if(id==='inspector')entry.body.hidden=false;dock(id,entry.edge);}
  }
  function snapshot(){
    const panels:DesktopLayout['docks']['panels']={};
    for(const [id,e] of frames)panels[id]={
      edge:e.edge,hidden:e.concealed,restoreFloating:e.restoreFloating,collapsed:e.frame.classList.contains('desktop-dock-collapsed')
    };
    return {panels,left:stacks.get('left')!.active,right:stacks.get('right')!.active};
  }
  function restore(saved:DesktopLayout['docks']){
    for(const [id,e] of frames){
      const panel=saved.panels[id];
      if(!panel||id!=='tools'&&panel.edge!=='left'&&panel.edge!=='right')continue;
      dock(id,panel.edge);
      if(panel.hidden)hide(id,panel.restoreFloating);
      if(id==='tools'&&panel.collapsed&&(panel.edge==='top'||panel.edge==='bottom')){
        e.frame.classList.add('desktop-dock-collapsed');
        e.frame.querySelector('.desktop-dock-title')?.setAttribute('aria-expanded','false');
      }
    }
    for(const edge of ['left','right'] as const)if(saved[edge])choose(edge,saved[edge]);
    update();
  }
  return{snapshot,restore,dock,hide,show,visibility:()=>[...frames].map(([id,e])=>({id,hidden:e.concealed})),body:(id:DesktopPanel)=>frames.get(id)!.body,
    floating(id:DesktopPanel){const entry=frames.get(id)!;entry.floating=true;entry.concealed=false;entry.frame.hidden=true;update();},
    edge:(id:DesktopPanel)=>frames.get(id)!.edge};
}
