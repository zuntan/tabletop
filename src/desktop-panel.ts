import {installContextMenu} from './desktop-context-menu';
import {initializePreferences,watchStyle} from "./desktop-preferences";
await initializePreferences();watchStyle();
import {linkOptions} from './desk-link-menu';
import {createPanelTabs} from './panel-tabs';
import type {DesktopPanel} from './desktop-docks';
import {objectFilterIncludes,readObjectFilter,writeObjectFilter} from './object-filter';
import {dataBytes} from './binary-envelope';
import {confirmAction} from './confirm-dialog';
import {native} from './desktop-host';
import {installDesktopLinks} from './desktop-links';
import {samePanelStamp,type PanelPacket,type PanelAction} from './desktop-panel-protocol';
import type {ControlDesk} from './control-desk';
import {randomUuid} from './portable-crypto';
import {t,setUiLanguage,isUiLanguage,getUiLanguage} from './i18n';
import {translateUi} from './i18n/dom';
import {installDesktopTextInput} from './desktop-text-input';
import {toolMarkup,sidebarMarkup} from './editor-markup';
import {groupToolbar,iconButton} from './toolbar';
import {createIcon} from './icons';
import {createAuthoring} from './authoring';
import {createFormatControls} from './format-controls';
import {createColorControls} from './color-controls';
import {createToneControls} from './tone-controls';
import {createShapePicker} from './shape-picker';
import {createPropertyEditor} from './property-editor';
import {createPropertyDecorations} from './property-decorations';
import {createStampControls} from './stamp-controls';
import {createReactionControls,createReactionSizeControls} from './reactions';
import {createStickerControls} from './sticker-controls';
import {createPropControls} from './prop-controls';
import {createAlignmentPanel} from './alignment-panel';
import {createLockControls} from './lock-controls';
import {lockOperations,lockSelectionState} from './object-lock';
import {fileGroup} from './clear-files';
import {createSidebar} from './sidebar';
import {propertyEditable,propertyTargets} from './property-selection';
import type {DeskObject,Operation} from './model';
import {bytesDataUrl} from './binary-envelope';
import './style.css';import './authoring.css';import './sidebar.css';import './diagram.css';import './desktop-mode.css';import './desktop-panel.css';

const api=native(),parameters=new URLSearchParams(location.search);
const role=parameters.get('panel') as DesktopPanel,instance=parameters.get('instance')!;
const roles=(parameters.get('members')??role).split(',') as DesktopPanel[];
if(!roles.length||roles.some(p=>!['tools','inspector','alignment','search'].includes(p))||!instance)throw Error('Invalid panel window');
const language=parameters.get('language');if(isUiLanguage(language))await setUiLanguage(language);
document.documentElement.dataset.appMode='desktop';document.documentElement.dataset.panelWindow=role;
document.title=roles.length>1?t('desktop:panelGroup'):t(`desktop:${role}` as 'desktop:tools');
const host=document.querySelector<HTMLElement>('#app')!;
let inputInstalled=false;
async function mountPanel(role:DesktopPanel,app:HTMLElement){
const bar=document.createElement('div');bar.id='floating-panel-heading';
const title=document.createElement('span');bar.append(title);
const placement=document.createElement('button');placement.type='button';placement.id='floating-panel-placement';placement.setAttribute('aria-label',t('desktop:dock'));placement.setAttribute('aria-haspopup','menu');placement.setAttribute('aria-expanded','false');
const placementMenu=document.createElement('div');placementMenu.id='floating-panel-menu';placementMenu.popover='auto';placementMenu.setAttribute('role','menu');
placement.append(createIcon('chevron-down',12));placement.title=t('desktop:dock');placement.popoverTargetElement=placementMenu;
for(const edge of role==='tools'?['top','bottom','left','right']:['left','right']){const button=document.createElement('button');button.type='button';button.dataset.dockEdge=edge;button.setAttribute('role','menuitem');button.textContent=t(`desktop:${edge}` as 'desktop:left');button.onclick=()=>{placementMenu.hidePopover();void close(edge);};placementMenu.append(button);}
const hidePanel=document.createElement('button');hidePanel.type='button';hidePanel.dataset.panelHide='';hidePanel.setAttribute('role','menuitem');hidePanel.textContent=t('desktop:hide');hidePanel.onclick=()=>{placementMenu.hidePopover();void prepare().then(ok=>{if(ok)submit({kind:'hide'});});};placementMenu.append(hidePanel);
placementMenu.addEventListener('toggle',()=>placement.setAttribute('aria-expanded',String(placementMenu.matches(':popover-open'))));
placement.addEventListener('click',()=>{const rect=placement.getBoundingClientRect();placementMenu.style.left=`${Math.max(4,rect.right-156)}px`;placementMenu.style.top=`${rect.bottom+2}px`;});
bar.append(placement);app.append(placementMenu);
const body=document.createElement('div');body.id='floating-panel-body';
const status=document.createElement('p');status.id='floating-panel-status';status.setAttribute('role','status');app.append(bar,body,status);
const discard=document.createElement('button');discard.id='floating-discard';discard.type='button';discard.textContent=t('desktop:discardInput');discard.hidden=true;app.append(discard);
let filePicking=false,discarding=false,confirmingClose=false,commitFailed=false,failures=0,editEpoch=0;
let state:PanelPacket,initialized=false,composing=0,pending=0,editing=false,lastSession='',latest:PanelPacket|undefined;
let refreshView=()=>{},clearView=()=>{},closePalettes=()=>{},hasDrafts=()=>false,localTab=(_id:string)=>{};


const waiting=new Map<string,{resolve:(value:unknown)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>;accepted?:(packet:PanelPacket)=>void}>();
let queue=Promise.resolve();
installDesktopLinks(report);
function report(error:unknown){status.textContent=error instanceof Error?error.message:String(error);status.hidden=false;}
function accept(packet:PanelPacket){if(packet.panel!==role||packet.instance!==instance||state&&packet.serial<=state.serial)return;
 if(latest&&packet.serial<=latest.serial)return;
 if(composing){latest=packet;return;}
 const active=document.activeElement;
 const draft=active instanceof HTMLInputElement||active instanceof HTMLTextAreaElement?{node:active,value:active.value,start:active.selectionStart,end:active.selectionEnd}:undefined;
 const changed=!!state&&(state.stamp.session!==packet.stamp.session||state.stamp.epoch!==packet.stamp.epoch||state.stamp.generation!==packet.stamp.generation);
 const contextChanged=state&&(state.stamp.session!==packet.stamp.session||state.stamp.epoch!==packet.stamp.epoch||state.stamp.generation!==packet.stamp.generation||state.stamp.selection!==packet.stamp.selection);
 // Image selection holds an operation lease, not an inspector text draft.
 if(contextChanged&&(editing&&!filePicking||hasDrafts()||commitFailed)){latest=packet;report(t('editing:changedDraft'));return;}
 if(contextChanged){for(const popup of document.querySelectorAll<HTMLElement>(':popover-open'))popup.hidePopover();closePalettes();}
 state=packet;
 document.documentElement.dataset.theme=packet.theme;
 if(getUiLanguage()!==packet.language)void setUiLanguage(packet.language).then(()=>{translateUi(app);refreshView();});
 if(!initialized){initialized=true;initialize();}else if(contextChanged){clearView();}
 title.textContent=t(`desktop:${role}` as 'desktop:tools');document.title=roles.length>1?t('desktop:panelGroup'):title.textContent;
 updatePlacement();refreshView();if(packet.activeTab)receiveVisible(packet.activeTab);app.dataset.panelReady='true';document.body.dataset.panelReady='true';document.body.dataset.ownerRevision=String(state.stamp.revision);document.body.dataset.selectedType=selected().length===1?selected()[0].type:selected().length?'mixed':'none';
 if(!changed&&!contextChanged&&draft?.node.isConnected){draft.node.value=draft.value;if(draft.start!==null&&draft.end!==null){try{draft.node.setSelectionRange(draft.start,draft.end);}catch{}}}
}
function updatePlacement(){
 if(placementMenu.matches(':popover-open'))return;
 for(const node of placementMenu.querySelectorAll('[data-group-choice]'))node.remove();
 if(role==='tools')return;
 const targets=['inspector','alignment','search'].filter(p=>!(state.members??[role]).includes(p as DesktopPanel));
 for(const target of targets){const button=document.createElement('button');button.type='button';button.dataset.groupChoice=target;button.textContent=t('desktop:joinPanel',{name:t(`desktop:${target}` as 'desktop:search')});button.onclick=()=>{placementMenu.hidePopover();void prepare().then(ok=>{if(ok)submit({kind:'group',target:target as DesktopPanel});});};placementMenu.append(button);}
 if((state.members?.length??1)>1){const b=document.createElement('button');b.type='button';b.dataset.groupChoice='detach';b.textContent=t('desktop:detachPanel');b.onclick=()=>{placementMenu.hidePopover();void prepare().then(ok=>{if(ok)submit({kind:'detach'});});};placementMenu.append(b);}
}
function send(action:PanelAction,target=state?.stamp,accepted?:(packet:PanelPacket)=>void):Promise<unknown>{
 if(!state)return Promise.reject(Error('The panel is not ready'));
 const stamp={...target};
 const result=queue.then(()=>new Promise((resolve,reject)=>{
  const id=randomUuid();const timer=setTimeout(()=>{waiting.delete(id);reject(Error('The operation timed out. Check the desk before trying again.'));},15000);
  waiting.set(id,{resolve,reject,timer,accepted});
  void api.core.invoke('desktop_panel_request',{request:{panel:role,instance,id,stamp,deadline:Date.now()+15000,action}}).catch(error=>{clearTimeout(timer);waiting.delete(id);reject(error);});
 }));queue=result.then(()=>{},()=>{});return result;
}
function isMutation(action:PanelAction){return ['operations','create','format','stamp','sticker','files'].includes(action.kind);}
function submit(action:PanelAction):Promise<void>{
 if(discarding)return Promise.resolve();
 if(action.kind==='search'&&action.action!=='tab'){action={...action,listNumber:state.search.active+1,listId:state.search.lists[state.search.active].listId};}
 pending++;body.setAttribute('aria-busy','true');
 const result=send(action).then(()=>{if(isMutation(action)&&!hasDrafts()){commitFailed=false;discard.hidden=true;}status.hidden=!commitFailed;}).catch(error=>{failures++;if(isMutation(action)){commitFailed=true;discard.hidden=false;}report(error);throw error;}).finally(()=>{pending--;body.setAttribute('aria-busy',String(pending>0));queueMicrotask(endEdit);});
 void result.catch(()=>{});return result;
}

const commitOperations=(operations:Operation[],selectId?:string)=>{const resets=operations.flatMap(operation=>operation.kind==='update'?{id:operation.id,keys:Object.keys(operation.patch).filter(key=>(operation.patch as Record<string,unknown>)[key]===undefined)}:[]).filter(reset=>reset.keys.length);return submit({kind:'operations',operations,selectId,resets});};
const operations=(ops:Operation[],selectId?:string)=>{void commitOperations(ops,selectId);};
const tool=(name:string)=>submit({kind:'tool',name});
const facades=new Map<string,ControlDesk>();
function desk():ControlDesk{const key=state.stamp.session+':'+state.stamp.generation;const old=facades.get(key);if(old)return old;const value:ControlDesk={get:id=>{const value=state.scene.find(object=>object.id===id);if(!value)throw Error('The object was removed');return structuredClone(value);},snapshot:()=>structuredClone(state.scene),selected:()=>state.selected.slice(),settingsSnapshot:()=>structuredClone(state.settings),listSettings:()=>structuredClone(state.series),get revision(){return state.stamp.revision;}};facades.set(key,value);return value;}
const selected=()=>state.selected.map(id=>state.scene.find(object=>object.id===id)!).filter(Boolean);
function element<T extends HTMLElement=HTMLElement>(selector:string){return app.querySelector<T>(selector)!;}
function toolButton(id:string,icon:Parameters<typeof createIcon>[0],label:string){const button=document.createElement('button');button.id=id;button.type='button';button.append(id==='forward'?document.createTextNode('↑'):id==='backward'?document.createTextNode('↓'):createIcon(icon));button.title=label;button.setAttribute('aria-label',label);button.onclick=()=>tool(id);return button;}
function initialize(){
 const view=desk();lastSession=state.stamp.session;
 if(role==='alignment'){
  body.innerHTML='<section></section>';
  const alignment=createAlignmentPanel(body,view,{ready:()=>state.ready,visible:()=>true,reference:()=>state.reference,
   action:action=>submit({kind:'align',action}),apply:()=>{},measure:()=>[],redraw:()=>{},report});
  refreshView=()=>alignment.refresh();return;
 }
 if(role==='search'){initializeSearch();return;}
 if(role==='tools')initializeTools(view);else initializeInspector(view);
}
function initializeTools(view:ControlDesk){
 body.innerHTML=`<nav>${toolMarkup}</nav><div id="series-panel" hidden></div><div id="property-colors-placeholder" hidden></div>`;
 translateUi(body);const nav=element('nav');groupToolbar(nav);nav.querySelector('.toolbar-view')!.remove();
 const authoring=createAuthoring(view,element('#authoring-tools'),element('#series-panel'),element('#numbering'),element('#selection-mode'),operations,()=>state.point,report,{choose:id=>{void submit({kind:'seriesChoice',id});}});
 const format=createFormatControls(view,element('#authoring-tools'),operations,report,{memory:()=>state.formatMemory,action:(index,capture)=>{void submit({kind:'format',index,capture});}});
 createColorControls(element('#property-colors-placeholder'),()=>{});
 const tone=createToneControls(view,element('#authoring-tools'),element('#property-colors-placeholder'),operations);
 for(const button of nav.querySelectorAll<HTMLButtonElement>('[data-add]'))button.onclick=()=>submit({kind:'create',type:(button.dataset.add==='arrow'?'line':button.dataset.add) as DeskObject['type'],...(button.dataset.add==='arrow'?{extra:{endMarker:'arrow' as const}}:{})});
 linkOptions(element('[data-add=link]'),path=>submit({kind:'deskLink',path}),report);
 createShapePicker(element('[data-add=rect]'),type=>submit({kind:'create',type}));
 element('[data-add=roundedRect]').remove();element('[data-add=ellipse]').remove();
 element<HTMLButtonElement>('#selection-mode').onclick=()=>tool('selection-mode');
 element<HTMLButtonElement>('#clear-ai-pointing').onclick=()=>tool('clear-ai-pointing');
 element<HTMLButtonElement>('#clipboard').onclick=()=>tool('clipboard');
 element<HTMLButtonElement>('#numbering-settings').onclick=()=>tool('numbering-settings');
 // File selection belongs to this window, preserving the user's native activation.
 const file=document.createElement('input');file.type='file';file.accept='image/*';file.multiple=true;file.hidden=true;body.append(file);
 let fileTarget:PanelPacket['stamp']|undefined,fileLease:Promise<unknown>=Promise.resolve();
 element<HTMLButtonElement>('#image').onclick=()=>{fileTarget={...state.stamp};filePicking=true;editing=true;fileLease=send({kind:'editing',value:true});void fileLease.catch(report);file.click();};
 file.oncancel=()=>{filePicking=false;editing=false;void send({kind:'editing',value:false}).catch(report);};
 file.onchange=()=>{const files=[...file.files??[]];let target=fileTarget;file.value='';void (async()=>{try{await fileLease;for(const f of files){if(f.size>10*1024*1024)throw Error('Image exceeds the 10 MB limit');await send({kind:'files',files:[{name:f.name,type:f.type,data:bytesDataUrl(new Uint8Array(await f.arrayBuffer()))}]},target,packet=>{target={...packet.stamp};});}status.hidden=true;}catch(error){report(error);}finally{filePicking=false;editing=false;await send({kind:'editing',value:false}).catch(report);}})();};
 const parts=element('.toolbar-parts');
 for(const[id,icon,key]of [['wayfinder-create','directions','wayfinder'],['clip-create','paperclip','clip'],['file-create','file-lock','clearFolder'],['ruler-create','ruler-2','ruler'],['doodle-create','pencil','doodle'],['cutout-create','scissors','cutout'],['image-trim','photo','trim']] as const)parts.append(toolButton(id,icon,t(key==='trim'?'editing:trim.title':`messages:${key}` as 'messages:clip')));
 const formatArea=element('#authoring-tools');
 for(const[id,icon,key]of [['front','arrow-bar-to-up','front'],['forward','arrow-up-right','forward'],['backward','arrow-back-up','backward'],['back','arrow-bar-to-down','back'],['delete-animated','x','animatedDelete'],['mouse-lock','lock','lock'],['grid-snap','grid-dots','snap'],['label-descriptions','list-numbers','pinText'],['camera-capture','camera','camera']] as const)formatArea.append(toolButton(id,icon,t(['lock','snap','pinText'].includes(key)?`toolbar:${key}.description` as 'toolbar:lock.description':`messages:${key}` as 'messages:front')));
 const stamps=document.createElement('div'),reactions=document.createElement('div'),stickers=document.createElement('div'),props=document.createElement('div'),dummy=document.createElement('form');dummy.hidden=true;const propertyControls=document.createElement('div');propertyControls.hidden=true;propertyControls.append(dummy);body.append(propertyControls);stamps.id='stamp-controls';stickers.id='sticker-toolbar';reactions.id='reaction-controls';props.id='prop-controls';parts.append(stamps,stickers,reactions,props);
 const stamp=createStampControls(stamps,selected,operations,{memory:()=>state.stampMemory,press:(designId,dated)=>{void submit({kind:'stamp',designId,dated});},date:dated=>{void submit({kind:'stampDate',dated});}}),reaction=createReactionControls(reactions,selected,operations),sticker=createStickerControls(dummy,selected,operations,report,stickers,{memory:()=>state.stickerMemory,commit:action=>{void submit({kind:'sticker',action});}});
 createPropControls(props,(preset,src)=>submit({kind:'create',type:'prop',extra:{src,text:preset.name,width:preset.width,height:preset.height}}),report,()=>{const opened={...state.stamp};return()=>samePanelStamp(opened,state.stamp);});
 // Drawing modes still act on the owner's canvas; only their menu is local.
 const lineMenu=document.createElement('select');lineMenu.id='floating-line-mode';lineMenu.setAttribute('aria-label',t('actions:lineInput'));
 for(const[value,label]of [['','actions:lineInput'],['continuous','actions:continuous'],['free','actions:free']] as const)lineMenu.append(new Option(t(label),value));
 lineMenu.onchange=()=>{if(lineMenu.value)tool(`line-${lineMenu.value}`);lineMenu.value='';};element('[data-add=line]').after(lineMenu);
 // Keep the controls following the format section together, starting at pin settings.
 const options=document.createElement('div');options.className='toolbar-options-group';
 let next:Element|null=element('#numbering-settings');while(next){const current=next;next=next.nextElementSibling;options.append(current);}formatArea.append(options);

 refreshView=()=>{authoring.setChosen(state.chosenSeries);authoring.setOpen(state.seriesOpen);authoring.update();format.update();tone.update();stamp.update(selected());reaction.update(selected());sticker.update();
  element<HTMLButtonElement>('#clear-ai-pointing').disabled=!state.pointed;
  element('#grid-snap').setAttribute('aria-pressed',String(state.grid));};
 closePalettes=()=>authoring.close();
 clearView=()=>{authoring.bindDesk(desk());format.bindDesk(desk());tone.bindDesk(desk());};
}
function initializeInspector(view:ControlDesk){
 body.innerHTML=`<div id="workspace" hidden></div><aside>${sidebarMarkup}</aside><nav hidden><button id="numbering"></button><button id="selection-mode"></button><div id="hidden-authoring"></div><button id="grid-snap"></button></nav>`;
 element('#open-url span').setAttribute('data-i18n','desktop:openBrowser');
 translateUi(body);const sidebar=createSidebar(body,false,true);let syncingTab=false;localTab=id=>{syncingTab=true;try{sidebar.show(id);}finally{syncingTab=false;}};body.addEventListener('sidebar-change',()=>{if(!syncingTab){const tab=element('.sidebar-tabs [aria-selected=true]').id.slice(4) as 'properties';submit({kind:'view',tab:'inspector:'+tab});}});element('#sidebar-toggle').remove();
 element('#panel-alignment').remove();element('#panel-search').remove();
 body.addEventListener('object-filter-change',()=>{void submit({kind:'inspectorFilter',filter:readObjectFilter(body)});});
 const form=element<HTMLFormElement>('#properties');
 const editor=createPropertyEditor(form,view,commitOperations,message=>{commitFailed=true;failures++;discard.hidden=false;report(message);},{retainDraftOnError:true,settled:()=>queueMicrotask(endEdit),discarded:()=>{if(!editor.isEditing()){commitFailed=false;discard.hidden=true;status.hidden=true;}},accepted:()=>{if(!editor.isEditing()){commitFailed=false;discard.hidden=true;status.hidden=true;}}}),decorations=createPropertyDecorations(form);
 hasDrafts=()=>editor.isEditing();
 const colors=createColorControls(element('#color-controls'),operations,'',{commonOnly:true});
 // Authoring supplies the same pin-series editor, but its hidden tool row is not a second toolbar.
 const authoring=createAuthoring(view,element('#hidden-authoring'),element('#series-panel'),element('#numbering'),element('#selection-mode'),operations,()=>state.point,report,{choose:id=>{void submit({kind:'seriesChoice',id});}});
 const tone=createToneControls(view,element('#hidden-authoring'),element('#color-controls'),operations);
 const size=createReactionSizeControls(form,selected,operations,report);
 const sticker=createStickerControls(form,selected,operations,report,document.createElement('div'),{memory:()=>state.stickerMemory,commit:action=>{void submit({kind:'sticker',action});}});
 const lock=createLockControls(element('#grid-snap'),form,()=>{const objects=[...new Set(state.selected.flatMap(id=>fileGroup(state.scene,id).map(object=>object.id)))].map(id=>view.get(id));operations(lockOperations(objects,lockSelectionState(objects).nextLocked));});
 const cutout=document.createElement('div');cutout.id='cutout-status';const caption=document.createElement('span'),toggle=document.createElement('button'),copy=document.createElement('button');toggle.id='cutout-toggle';copy.id='cutout-copy-image';toggle.type=copy.type='button';copy.textContent=t('editing:copyImage');toggle.onclick=()=>tool('cutout-toggle');copy.onclick=()=>{if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined'){report(t('editing:clipboardUnsupported'));return;}const png=send({kind:'cutoutCopy'}).then(value=>{const result=value as {dataUrl:string;width:number;height:number};return new Blob([new Uint8Array(dataBytes(result.dataUrl)).buffer],{type:'image/png'});});void navigator.clipboard.write([new ClipboardItem({'image/png':png})]).catch(report);};cutout.append(caption,toggle,copy);form.after(cutout);
 let listKey='',historyKey='';
 for(const id of ['front','back','delete','card-fit-text','text-measure'])element<HTMLButtonElement>('#'+id).onclick=()=>tool(id);
 for(const control of form.querySelectorAll<HTMLButtonElement>('[data-link-display],[data-wayfinder-mode]'))control.onclick=()=>{const field=form.elements.namedItem(control.dataset.linkDisplay?'linkDisplay':'wayfinderMode') as HTMLSelectElement;field.value=control.dataset.linkDisplay??control.dataset.wayfinderMode!;field.dispatchEvent(new Event('change',{bubbles:true}));};
 element<HTMLButtonElement>('#prop-head-selection').onclick=()=>{const field=form.elements.namedItem('propSelection') as HTMLSelectElement;field.value=field.value==='head'?'normal':'head';field.dispatchEvent(new Event('change',{bubbles:true}));};
 refreshView=()=>{
  if(element('.sidebar-tabs [aria-selected=true]').id!==`tab-${state.inspectorTab}`){syncingTab=true;sidebar.show(state.inspectorTab);syncingTab=false;}
  const objects=selected();form.hidden=!objects.length;if(objects.length)editor.sync(objects);else editor.clear();decorations();
  element('#selected-label').textContent=objects.length?t('shell:selected',{count:objects.length,ids:state.selected.join(', ')}):t('shell:nothingSelected');
  colors.update(objects);tone.update();authoring.setChosen(state.chosenSeries);authoring.setOpen(state.seriesOpen);authoring.update();size.update();sticker.update();lock.update(objects);
  element('#color-controls').hidden=!objects.length;
  element('#properties-empty').hidden=!state.inspectorPresentation.propertiesEmpty;
  element<HTMLButtonElement>('#card-fit-text').hidden=!state.inspectorPresentation.fitVisible;element<HTMLButtonElement>('#card-fit-text').disabled=state.inspectorPresentation.fitDisabled;
  const link=element<HTMLAnchorElement>('#open-url');link.hidden=!state.inspectorPresentation.url;if(state.inspectorPresentation.url)link.href=state.inspectorPresentation.url;
  const target=objects.length===1?objects[0]:undefined;cutout.hidden=!target?.cutout;caption.textContent=t('editing:cutoutConfigured');toggle.textContent=target?.cutout?.enabled?'ON':'OFF';toggle.setAttribute('aria-pressed',String(!!target?.cutout?.enabled));copy.hidden=!target?.cutout?.enabled;copy.disabled=target?.type==='web';
  writeObjectFilter(body,state.filter);
  const nextListKey=JSON.stringify([state.scene.map(object=>[object.id,object.type,object.text,object.seriesId]),state.selected,state.filter,state.settings.series,state.stamp.generation,getUiLanguage()]);
  if(nextListKey!==listKey){listKey=nextListKey;const objectList=element('#object-list');objectList.replaceChildren();const listed=state.scene.slice().reverse().filter(object=>objectFilterIncludes(object,state.scene,state.filter));for(const object of listed){
   const row=document.createElement('button');row.type='button';row.className='object-row';row.classList.toggle('active',state.selected.includes(object.id));const type=object.deskPath?t('tools:deskLink'):object.type==='label'?t('tools:pinsTitle',{name:state.settings.series.find(series=>series.id===object.seriesId)?.name??object.seriesId}):t(`tools:objects.${object.type}`);row.textContent=`${type} · ${object.text?.slice(0,22)||object.id}`;
   row.onclick=event=>submit({kind:'select',id:object.id,add:event.ctrlKey||event.shiftKey});objectList.append(row);
  }
  element('#count').textContent=String(listed.length);}
  const nextHistoryKey=JSON.stringify(state.history);if(nextHistoryKey===historyKey)return;historyKey=nextHistoryKey;
  const history=element('#history');history.replaceChildren();for(const item of state.history){const row=document.createElement('div');row.className='history-row';row.textContent=item.text;row.title=item.title;history.append(row);}
 };
 closePalettes=()=>{authoring.close();colors.close();};
 clearView=()=>{if(editor.isEditing())report(t('editing:changedDraft'));editor.bindDesk(desk());authoring.bindDesk(desk());tone.bindDesk(desk());};
}
function initializeSearch(){
 body.innerHTML='<section id="text-list-controls"><div id="text-list-tabs" role="tablist"></div><form class="text-list-search"><input id="text-list-query" type="search" maxlength="1000"><button type="submit"></button></form><h3 id="text-list-heading"></h3><div class="text-list-toolbar"><span id="text-list-count"></span><button id="text-list-clear"></button></div><p id="text-list-notice"></p><div class="text-list-results"></div></section>';
 const input=element<HTMLInputElement>('#text-list-query'),form=element<HTMLFormElement>('form');
 input.oninput=()=>submit({kind:'search',action:'draft',query:input.value});
 form.onsubmit=event=>{event.preventDefault();submit({kind:'search',action:'search',query:input.value});};element<HTMLButtonElement>('#text-list-clear').onclick=()=>submit({kind:'search',action:'clear'});
 let last='';
 refreshView=()=>{
  const snapshot=state.search;if(!snapshot)return;
  const list=snapshot.lists[snapshot.active];
  form.hidden=list.mode==='custom';input.placeholder=t('controls:search.query');input.setAttribute('aria-label',input.placeholder);
  if(document.activeElement!==input)input.value=list.draftQuery;
  form.querySelector('button')!.textContent=t('controls:search.submit');element('#text-list-clear').textContent=t('controls:search.clear');
  element('#text-list-heading').hidden=list.mode!=='custom';element('#text-list-heading').textContent=list.title??'';
  element('#text-list-count').textContent=t('controls:search.results',{count:list.items.length});
  element('#text-list-notice').textContent=list.searching?t('controls:search.searching'):list.truncated?t('controls:search.truncated'):!list.items.length?t('controls:search.hint'):'';
  const key=JSON.stringify(snapshot);if(last===key)return;last=key;
  const tabs=element('#text-list-tabs');tabs.replaceChildren();snapshot.lists.forEach((_:unknown,index:number)=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(index===snapshot.active));b.textContent=t('controls:search.tab',{number:index+1});b.onclick=()=>submit({kind:'search',action:'tab',number:index+1});tabs.append(b);});
  const results=element('.text-list-results');results.replaceChildren();list.items.forEach((item:any,index:number)=>{
   const row=document.createElement('button');row.className='text-list-row';row.type='button';row.setAttribute('aria-current',String(index===list.active));row.disabled=!snapshot.existing.includes(item.id);
   const meta=document.createElement('span');meta.className='text-list-meta';const number=document.createElement('span');number.className='text-list-number';number.textContent=`${index+1}.`;const id=document.createElement('span');id.className='text-list-id';id.textContent=item.id;const kind=document.createElement('span');kind.className='text-list-kind';kind.textContent=item.kind==='text'?t('controls:search.body'):item.kind==='mermaid'?'Mermaid':'Wireloom';meta.append(number,id,kind);
   const snippet=document.createElement('span');snippet.className='text-list-snippet';const mark=document.createElement('mark');mark.textContent=item.snippet.match;snippet.append((item.snippet.leading?'…':'')+item.snippet.before,mark,item.snippet.after+(item.snippet.trailing?'…':''));row.append(meta,snippet);row.onclick=()=>submit({kind:'search',action:'choose',number:index+1});results.append(row);
  });
 };
}
// Keep native text editing in its own WebView. Main-window commands never handle field Undo.
document.addEventListener('compositionstart',()=>composing++,true);
document.addEventListener('compositionend',event=>{composing=Math.max(0,composing-1);if(!composing)setTimeout(()=>{
 // Shared field handlers commit first, including composition that ended after blur.
 const field=event.target as HTMLElement;if(!document.hasFocus()&&document.activeElement===field)field.blur();
 if(document.activeElement!==field)endEdit();
 if(latest){const packet=latest;latest=undefined;accept(packet);}
 },0);},true);
function beginEdit(){if(!editing&&!discarding){editing=true;const epoch=++editEpoch;void send({kind:'editing',value:true}).catch(error=>{if(editEpoch===epoch)editing=false;report(error);});}}
function endEdit(){if(!filePicking&&!composing&&!confirmingClose&&!pending&&!commitFailed&&!hasDrafts()&&editing){editing=false;editEpoch++;void send({kind:'editing',value:false}).catch(report);}}
body.addEventListener('input',event=>{if((event.target as Element).matches('input,textarea,select')){discard.hidden=true;beginEdit();}});
body.addEventListener('compositionstart',beginEdit,true);
body.addEventListener('change',()=>queueMicrotask(endEdit));
body.addEventListener('focusout',()=>queueMicrotask(endEdit));
window.addEventListener('blur',()=>{if(!composing&&!filePicking)(document.activeElement as HTMLElement)?.blur();});
document.addEventListener('keydown',event=>{if(!event.isComposing&&event.keyCode!==229&&['Enter','Escape'].includes(event.key)&&!composing)queueMicrotask(endEdit);},true);
body.addEventListener('keydown',event=>{if(event.isComposing)return;if(!(event.target as Element).closest('input,textarea,select')&&(event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();tool(event.key.toLowerCase()==='y'||event.shiftKey?'redo':'undo');}});
async function prepare(){
 if(composing||filePicking){report(t('desktop:finishComposition'));return false;}
 const before=failures;(document.activeElement as HTMLElement)?.blur();await queue;await new Promise(resolve=>setTimeout(resolve,0));await queue;
 if(pending||composing)return false;
 if(commitFailed||hasDrafts()||failures!==before){report(t('desktop:commitFailed'));discard.hidden=false;return false;}
 return true;
}
async function close(edge?:string){if(!await prepare())return;
 submit({kind:'dock',edge:(edge??state.edge) as 'right'});
}
discard.onclick=()=>{void (async()=>{
 if(pending)return;confirmingClose=true;beginEdit();
 try{if(!await confirmAction(t('desktop:discardInputTitle'),t('desktop:discardInputMessage'),t('desktop:discardInput')))return;
  discarding=true;clearView();(document.activeElement as HTMLElement)?.blur();editing=false;await send({kind:'editing',value:false});await send({kind:'dock',edge:state.edge});
 }finally{confirmingClose=false;if(!discarding)endEdit();}
 })().catch(report);};
for(const event of ['input','change','focusout'])body.addEventListener(event,e=>{if(discarding)e.stopImmediatePropagation();},true);


async function connect(){
await api.event.listen<PanelPacket>('desktop-panel-state',event=>{try{accept(event.payload);}catch(error){report(error);}});
await api.event.listen<{id:string;result:{ok:boolean;error?:string;state?:PanelPacket;value?:unknown}}>('desktop-panel-reply',event=>{
 const item=waiting.get(event.payload.id);if(!item)return;waiting.delete(event.payload.id);clearTimeout(item.timer);const result=event.payload.result;
 try{if(result.state){if(result.ok)item.accepted?.(result.state);accept(result.state);}}catch(error){report(error);}
 if(result.ok)item.resolve(result.value);else item.reject(Error(result.error??'Panel operation failed'));
});

const platform=await api.core.invoke<{platform:string}>('desktop_panel_hello',{panel:role,instance});if(platform.platform==='linux'&&!inputInstalled){inputInstalled=true;installDesktopTextInput(document,report,()=>state?`${state.stamp.session}:${state.stamp.generation}:${state.stamp.epoch}`:undefined);}

}
await connect().catch(report);
return {prepare,placement,bar,report,dockAll:()=>submit({kind:'dockGroup'}),tab:(id:string)=>localTab(id),view:(tab:string)=>submit({kind:'view',tab})};
}

const views=new Map<DesktopPanel,{root:HTMLElement;controls:Awaited<ReturnType<typeof mountPanel>>}>();
let active=roles.includes('inspector')?'inspector:properties':roles[0];
const tabs=createPanelTabs(id=>{void activate(id);});
const groupHeading=document.createElement('div');groupHeading.className='desktop-panel-group-heading';groupHeading.append(tabs.node);host.append(groupHeading);
for(const panel of roles){const root=document.createElement('section');root.className='floating-panel-root';root.dataset.panelRole=panel;root.dataset.grouped='true';root.hidden=panel!==active.split(':')[0];host.append(root);views.set(panel,{root,controls:await mountPanel(panel,root)});}
function refreshTabs(){{for(const view of views.values())view.controls.bar.append(view.controls.placement);const current=views.get(active.split(':')[0] as DesktopPanel);if(current)groupHeading.append(current.controls.placement);}tabs.update(roles.flatMap(panel=>panel==='inspector'?['properties','objects','history'].map(id=>({id:'inspector:'+id,label:t(`controls:tabs.${id}` as 'controls:tabs.properties')})):[{id:panel,label:t(`desktop:${panel}` as 'desktop:search')}]),active);}
function receiveVisible(id:string){if(!roles.includes(id.split(':')[0] as DesktopPanel))return;active=id;for(const[panel,view]of views)view.root.hidden=panel!==id.split(':')[0];refreshTabs();}
async function activate(id:string){const current=views.get(active.split(':')[0] as DesktopPanel);if(current&&!await current.controls.prepare())return;receiveVisible(id);const view=views.get(id.split(':')[0] as DesktopPanel);if(id.startsWith('inspector:'))view?.controls.tab(id.split(':')[1]??'properties');await view?.controls.view(id).catch(report=>console.error(report));}

refreshTabs();
// Height-only user changes remain untouched. Fit after width changes settle.
if(role==='tools'&&roles.length===1){
 let width=innerWidth,timer:ReturnType<typeof setTimeout>|undefined;
 const fit=()=>{clearTimeout(timer);timer=setTimeout(()=>{
  const root=views.get('tools')!.root,body=root.querySelector<HTMLElement>('#floating-panel-body')!;
  const nav=body.querySelector<HTMLElement>('nav')!;
  const padding=getComputedStyle(body);
  const chrome=[...host.children,...root.children].filter(node=>node!==root&&node!==body&&!node.hasAttribute('hidden')&&!node.matches('[popover]'))
   .reduce((sum,node)=>sum+node.getBoundingClientRect().height,0);
  const contentHeight=Math.ceil(chrome+nav.getBoundingClientRect().height+parseFloat(padding.paddingTop)+parseFloat(padding.paddingBottom)+2);
  void api.core.invoke('desktop_tools_fit_height',{instance,viewportWidth:innerWidth,viewportHeight:innerHeight,contentHeight})
   .catch(error=>console.error('Tools height adjustment failed',error));
 },180);};
 window.addEventListener('resize',()=>{if(innerWidth===width)return;width=innerWidth;fit();});
 // Wait for the initial owner packet and fonts before the first fit.
 void document.fonts.ready.then(()=>{const observer=new MutationObserver(()=>{if(document.body.dataset.panelReady==='true'){observer.disconnect();fit();}});if(document.body.dataset.panelReady==='true')fit();else observer.observe(document.body,{attributes:true,attributeFilter:['data-panel-ready']});});
}
await api.event.listen<{instance:string}>('desktop-panel-close-requested',event=>{if(event.payload.instance!==instance)return;void(async()=>{for(const[panel,view]of views)if(!await view.controls.prepare()){active=panel==='inspector'?'inspector:properties':panel;for(const[p,v]of views)v.root.hidden=p!==panel;refreshTabs();return;}views.values().next().value?.controls.dockAll();})();});


import './ui-theme.css';import './reactions.css';import './stickers.css';

import './text-list.css';import './desk-identity.css';

installContextMenu(error=>views.get(active.split(':')[0] as DesktopPanel)?.controls.report(error));
