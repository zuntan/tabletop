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
  const menuButton=document.createElement('button');menuButton.id='desktop-panels';menuButton.type='button';menuButton.className='header-icon';menuButton.append(createIcon('layout-dashboard',18));menuButton.popoverTargetElement=menu;
  app.querySelector('header')!.append(menuButton);app.append(menu);
  const frames=new Map<DesktopPanel,{frame:HTMLElement;body:HTMLElement;select:HTMLSelectElement;edge:DockEdge;floating:boolean}>();
  const tools=app.querySelector<HTMLElement>('nav')!,inspector=app.querySelector<HTMLElement>('#sidebar')!;
  for(const [id,body,edge] of [['tools',tools,'top'],['inspector',inspector,'right'],['alignment',app.querySelector<HTMLElement>('#panel-alignment')!,'right'],['search',app.querySelector<HTMLElement>('#panel-search')!,'right']] as const){
    const frame=document.createElement('section');frame.className='desktop-dock-panel';frame.dataset.panel=id;
    const bar=document.createElement('div');bar.className='desktop-dock-heading';bar.addEventListener('keydown',event=>event.stopPropagation());
    const title=document.createElement('button');title.type='button';title.className='desktop-dock-title';title.dataset.desktopLabel=id;
    title.setAttribute('aria-expanded',String(id==='tools'||id==='inspector'));
    frame.classList.toggle('desktop-dock-collapsed',id==='alignment'||id==='search');
    title.onclick=()=>{const collapsed=frame.classList.toggle('desktop-dock-collapsed');title.setAttribute('aria-expanded',String(!collapsed));update();};
    const select=document.createElement('select');select.className='desktop-dock-placement';select.dataset.panelPlacement=id;
    for(const value of id==='tools'?['top','bottom','left','right','float']:['left','right','float']){
      const option=document.createElement('option');option.value=value;option.dataset.desktopLabel=value;if(value==='float'&&!hooks.float){option.disabled=true;option.dataset.desktopLabel='floatPending';}select.append(option);
    }
    select.value=edge;
    bar.append(title,select);frame.append(bar,body);edges[edge].append(frame);body.hidden=false;
    frames.set(id,{frame,body,select,edge,floating:false});
    select.onchange=()=>{const entry=frames.get(id)!;const value=select.value;
      if(entry.floating&&value!=='float'&&hooks.recover){void hooks.recover(id,value as DockEdge).catch(hooks.report);return;}
      if(!hooks.canMove()){select.value=entry.floating?'float':entry.edge;return;}
      if(value==='float'&&hooks.float)void hooks.float(id).catch(error=>{select.value=entry.edge;hooks.report(error);});
      else if(['left','right',...(id==='tools'?['top','bottom']:[])].includes(value))dock(id,value as DockEdge);else select.value=entry.edge;
    };
  }
  function dock(id:DesktopPanel,edge:DockEdge){
    const entry=frames.get(id)!;entry.edge=edge;entry.floating=false;entry.frame.hidden=false;entry.select.value=edge;if(id==='inspector')entry.body.hidden=false;
    edges[edge].append(entry.frame);entry.frame.dataset.edge=edge;update();
  }
  function update(){
    for(const [edge,node]of Object.entries(edges))node.hidden=![...node.children].some(child=>!(child as HTMLElement).hidden);
    for(const edge of ['left','right'] as const){const slot=edges[edge];const inspector=[...slot.children].some(node=>(node as HTMLElement).dataset.panel!=='tools'&&!(node as HTMLElement).hidden);
      main.style.setProperty(`--desktop-${edge}`,slot.hidden?'0px':inspector?'296px':'148px');
    }
    app.dispatchEvent(new Event('sidebar-change'));
  }
  function menuView(){menu.replaceChildren();for(const[id,entry]of frames){const row=document.createElement('label');const label=document.createElement('span');label.textContent=t(`desktop:${id}`);const select=entry.select.cloneNode(true) as HTMLSelectElement;select.value=entry.floating?'float':entry.edge;select.onchange=()=>{entry.select.value=select.value;entry.select.dispatchEvent(new Event('change'));menu.hidePopover();};row.append(label,select);menu.append(row);}const note=document.createElement('small');note.textContent=t('desktop:restoreHint');menu.append(note);}
  menu.addEventListener('beforetoggle',event=>{if((event as ToggleEvent).newState==='open')menuView();});
  function translate(){menuButton.title=t('desktop:panels');menuButton.setAttribute('aria-label',menuButton.title);for(const node of main.querySelectorAll<HTMLElement>('[data-desktop-label]'))node.textContent=t(`desktop:${node.dataset.desktopLabel}` as UiKey);for(const entry of frames.values())entry.select.setAttribute('aria-label',t('desktop:dock'));}
  // The inspector's existing show/hide control remains usable.
  new MutationObserver(()=>{const entry=frames.get('inspector')!;if(!entry.floating){entry.frame.hidden=entry.body.hidden;update();}}).observe(inspector,{attributes:true,attributeFilter:['hidden']});
  for(const[id,entry]of frames)dock(id,entry.edge);
  app.addEventListener('desktop-show-panel',event=>{const id=(event as CustomEvent<DesktopPanel>).detail;const entry=frames.get(id);if(entry){entry.frame.classList.remove('desktop-dock-collapsed');entry.frame.querySelector('.desktop-dock-title')?.setAttribute('aria-expanded','true');update();}});
  translate();document.addEventListener(languageChangeEvent,translate);
  return{dock,body:(id:DesktopPanel)=>frames.get(id)!.body,
    floating(id:DesktopPanel){const entry=frames.get(id)!;entry.floating=true;entry.frame.hidden=true;update();},
    edge:(id:DesktopPanel)=>frames.get(id)!.edge};
}
