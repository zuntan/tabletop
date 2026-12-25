import {appearanceOperations} from './appearance-defaults';
import {browserDefaults,readBrowserPreferences} from './browser-preferences';
import {applyUiFont} from './ui-font';
import {installContextMenu} from './desktop-context-menu';
import {startDesktopNetwork,type Conflict} from './desktop-network';
import {uiStorage} from './ui-storage';
import {desktopAgents,type Agent} from './desktop-agents';
import {preferences,initializePreferences,reloadPreferences,flushPreferences,watchStyle} from './desktop-preferences';
import {bindPopup,tr,type Item} from './desktop-menu';
import {linkOptions,recentItems} from './desk-link-menu';
import {pickDesktopFile,rememberDesktopFile} from './desktop-files';
import {readDesktopLayout} from './desktop-layout';
import {settingsSchema} from './settings';
import {textPrefix} from './text-prefix';
import {readObjectFilter,writeObjectFilter,objectFilterIncludes} from './object-filter';
import {createPropertyDecorations} from './property-decorations';
import {createDesktopFloating} from './desktop-floating';
import type {PanelAction} from './desktop-panel-protocol';
import type {DesktopPanel,DockEdge} from './desktop-docks';
import {native} from './desktop-host';
import {openDesktopExport} from './desktop-export';
import {openDesktopMedia} from './desktop-media';
import {configureMediaViewer} from './media-viewer';
import { SceneBitmaps } from './scene-bitmaps';
import {installDesktopLinks} from './desktop-links';
import {toolMarkup,sidebarMarkup} from './editor-markup';
import {createDesktopDocks} from './desktop-docks';
import {DeskSessions, type DeskSession} from './desk-sessions';
import {executeDeskRequest, type RequestEditor} from './desk-request';
import {createDeskTabs} from './desk-tabs';
import {formatDefaults,formatStorageKey,readFormatMemory} from './format-style';
import {createImageTrim} from './image-trim-editor';
import {createToneControls} from './tone-controls';
import {toneFill,toneFillOpacity} from './tone-drawing';
import { alignmentUnits } from './alignment';
import {lineAngleStep} from './line-angle';
import {connectedObjectForView} from './connector-view';
import { createAlignmentPanel } from './alignment-panel';
import {drawWireloomCard,renderWireloom} from './wireloom-card';
import {resizeHandles, type ResizeHandle} from './resize-handles';
import { uiErrorMessage } from './i18n/errors';
import { localizedLaunchName } from './desk-launch-name';
import { languageChangeEvent, t, getUiLanguage } from './i18n';
import { translateUi, uiAttribute, uiText, type UiKey } from './i18n/dom';
import {initialFocusTarget} from './initial-focus';
import {KeyboardGeometryEdit} from './keyboard-geometry';
import {newPartGridSize} from './grid';
import {snapInterval} from './grid-settings';
import {imageTypes} from './asset-format';
import {setPinVisibilityLabel} from './tool-caption';
import {MAX_ASSET_BYTES,checkAssetBytes} from './data-limits';
import {encodeDeskFile,decodeDeskFile} from './desk-file';
import {bytesDataUrl,dataBytes} from './binary-envelope';
import {createDesktopOverview} from './desktop-overview';
import {createDeskOverview} from './desk-overview';
import {createTopbarCollapse} from './topbar-collapse';
import {MAX_PDF_EXPORT_BYTES} from './pdf-export';
import {createStrokeWidthMode} from './stroke-width-mode';
import {createWayfinderNavigation} from './wayfinder-navigation';
import {captureBounds} from './desk-capture';
import {deskSceneRaster} from './desk-pdf';
import {browserPinFitOperations} from './pin-fit';
import {createCaptureCamera} from './capture-camera';
import {createDoodleEditor} from './doodle-editor';
import {emptyDoodle,doodleSource} from './doodle-values';
import {updateQrCardLayout} from './qr-card';
import {drawLinkDisplay,isUrlLink} from './link-display';
import {drawQrCard} from './qr-card';
import {defaultQrText,renderQrCode} from './qr-code';
import {createPinNavigation,pinNeighbours,pinRoot} from './pin-navigation';
import {createLineInput} from './line-input';
import {rulerCreateOperations,rulerFor,rulerDropTarget,rulerTarget} from './ruler-layout';
import {drawRuler} from './ruler-drawing';
import {pagesMode,desktopMode} from './runtime-mode';
import {createFileHost} from './file-host';
import {desktopPasteContent,desktopToolbarClipboard,startDesktopHost,openDesktopDialog,onDesktopModalClosed} from './desktop-host';
import './desktop-mode.css';
import './pages-mode.css';
import {createOriginGuides} from './origin-guides';
import {partClipboardToken,clipboardTransferSchema} from './clipboard-transfer';
import {applyTitleBackground} from './desk-appearance';
import {fileCreateOperations,fileFor,fileGroup} from './clear-files';
import {drawClearFile} from './clear-file-drawing';
import {createDeskToast} from './desk-toast';
import { createBellControls } from './bell-controls';
import { initialPartSize, initialImageSize, centeredPartPoint, initialLinePoints, initialLineDelta } from './initial-part-layout';
import { deskExportPreview, deskPdf, deskPng } from './desk-pdf';
import { createCutoutControls,rasterCutout } from './cutout-controls';
import { drawCutout } from './cutout-drawing';
import { cutoutTarget, cutoutSourceObject } from './logical-cutout';
import { BhDeletion, bhDeleteControls, DELETE_MODES, type DeleteMode } from './bh-delete';
import { choiceDialog, confirmAction, isConfirmDialogOpen, cancelConfirmDialog } from './confirm-dialog';
import { openBhPreview } from './bh-preview';
import { rasterPointedCard } from './part-raster';
import { ObjectMoveAnimator } from './object-move-animation';
import { drawClip } from './clip-drawing';
import { drawClipMembershipGuides } from './clip-membership';
import { drawStickers } from './stickers';
import { createStickerControls } from './sticker-controls';
import './stickers.css';
import { bundleOperations, unbundleOperations, clipFor, clipGroup, clipFollower, clipDropTarget, clipTarget } from './clip-bundles';
import { createPropControls } from './prop-controls';
import { drawStamp } from './stamps';
import { createStampControls } from './stamp-controls';
import { createShapePicker, createTextFitPicker } from './shape-picker';
import { isShapeType, shapePaths } from './shape-definitions';
import { createCalloutPicker } from './callout-picker';
import { calloutPath, drawCalloutLeader } from './text-callouts';
import { isPinAttachmentTarget,attachmentOffset } from './pin-attachments';
import { createDeskMenu } from './desk-menu';
import './style.css';
import { Desk, objectSchema, type Request, type DeskObject, type Operation } from './model';
import { type Point, anchorPoint, bounds, endpoints, isConnector, isShape } from './geometry';
import { createColorControls } from './color-controls';
import { buildJunctionRounding } from './junction-rounding';
import { drawMermaidCard, renderMermaid } from './mermaid-card';
import { drawConnector, drawShapeText, drawEndpointHandles, drawSnapTargets, updateScenePreview } from './diagram-drawing';
import { gestureOperations, gesturePreview, endpointSnap, endpointDragPoint, type Gesture } from './diagram-gestures';
import { createPropertyEditor } from './property-editor';
import { frameColors } from './frame-colors';
import { createUiThemeButton, getUiTheme, setUiTheme } from './ui-theme';
import './ui-theme.css';
import './diagram.css';
import './authoring.css';
import { createInlineEditor } from './inline-editor';
import { createAuthoring } from './authoring';
import { initialSettings, type Series } from './settings';
import { createFormatControls } from './format-controls';
import { groupToolbar, iconButton } from './toolbar';
import { drawLabelDescription, labelVisualBounds } from './label-description';
import { gridPoint, gridOrigin } from './grid';
import { pinPath } from './pin-shape';
import { drawOpenLink, drawDeskLinkIcon } from './link-card';
import { clipboardEventContent, readClipboardContent, svgClipboardFile, type ClipboardContent } from './clipboard';
import { singleClipboardUrl } from './part-clipboard';
import { effectivePinVisibility, pinTransform, pinScreenObject, pinThreadMembers, pinVisibilityNames, type PinVisibility } from './pin-series';
import { drawMarkdown, toggleMarkdownTask } from './markdown';
import { configureMarkdownImages } from './markdown-images';
import { createTextSelection } from './text-selection';
import { createAiTextSelection } from './ai-text-selection';
import { createActivityLed } from './activity-led';
import { createDeskBackground } from './desk-background';
import { fontFamilies, saveFontDefaults } from './desk-fonts';
import './activity-led.css';
import { measureDeskText } from './text-measure';
import './markdown.css';
import { createSidebar } from './sidebar';
import {createTextListPanel} from './text-list-panel';
import './sidebar.css';
import { selectedConnection } from './connection-creation';
import { drawAiPointing } from './ai-pointing';
import { createReactionControls, createReactionSizeControls, drawReactions } from './reactions';
import './reactions.css';
import { createDeskFileControls } from './desk-file-controls';
import { IMAGE_TITLE_HEIGHT } from './image-geometry';
import { headSelectedProp, propSelectionBounds } from './prop-selection';
import { wayfinderRoute,lineRoute,type WayfinderRoute } from './wayfinder-route';
import {wayfinderStartSchema,type WayfinderStartInput} from './wayfinder-input';
import {createWayfinderMap} from './wayfinder-map';
import { WayfinderTravel,WayfinderCancelled,type WayfinderStopReason } from './wayfinder-travel';
import { drawWayfinder } from './wayfinder-drawing';
import { BrowserConnection } from './pairing-client';
import { createDeskIdentityControls } from './desk-identity-controls';
import './desk-identity.css';
import { createThinkingMode } from './thinking-mode';
import { headerIcon } from './header-icon';
import { addFormNumberPresets, addPresetPalette } from './number-presets';
import { createLineStylePicker } from './line-style-picker';
import { createEndpointPicker } from './endpoint-picker';
import { parseConnectionUrl, ConnectionUrlError } from './connection-url';
import { randomUuid } from './portable-crypto';
import { connectionControls } from './connection-controls';
import { fittedCamera } from './focus-camera';
import { cameraView, movedCamera, type CameraMove } from './camera-control';
import { HumanScrollGuard } from './camera-activity';
import { CameraAnimator, type AnimationOptions } from './camera-animation';
import {zoomCaption} from './camera-zoom';
import {WheelZoom,WheelPan,wheelZoomFactor,wheelPixels} from './wheel-zoom';
import { lockOperations, lockSelectionState } from './object-lock';
import { createLockControls } from './lock-controls';
import { drawLockedSelection } from './lock-drawing';

const desktopConfig=desktopMode?await initializePreferences(true):undefined;
const browserConfig=desktopMode?undefined:readBrowserPreferences();
if(browserConfig)applyUiFont(browserConfig.uiFont);
function newDeskSettings(){
  const settings=initialSettings();
  Object.assign(settings,browserConfig?browserDefaults(browserConfig):preferences().defaults);
  settings.series[0].name=t('creation:digits');
  try{Object.assign(settings.defaults,formatDefaults(readFormatMemory(uiStorage().getItem(formatStorageKey)).current));}catch{/* Local defaults are optional. */}
  return settings;
}
const sessions=new DeskSessions(new Desk(newDeskSettings()));
let desk=sessions.active.desk;
let deskTabs:ReturnType<typeof createDeskTabs>|undefined;
let desktopModal=false,desktopModalReady=false,nativeComposition=0;
let floating:ReturnType<typeof createDesktopFloating>|undefined;
let floatingActionDepth=0;
let desktopDocks:ReturnType<typeof createDesktopDocks>|undefined;
let desktopOverview:ReturnType<typeof createDesktopOverview>|undefined;
let pendingRequests=0,pendingHumanTasks=0,pendingImagePicker=false,sessionEpoch=0;

configureMarkdownImages(id => { try { return desk.get(id); } catch { return undefined; } });
const doodleEditor=createDoodleEditor((id,patch)=>{execute([{kind:'update',id,patch}]);render();},notify);
let partClipboard = sessions.active.clipboard;
const app = document.querySelector<HTMLDivElement>('#app')!;
document.documentElement.dataset.appMode=desktopMode?'desktop':pagesMode?'pages':'desk';
app.innerHTML = `
  <header><div class="brand">Tabletop <small data-i18n="shell:tagline"></small></div>
    <span id="connection" class="badge" data-i18n="shell:disconnected"></span><span id="revision">rev. 0</span>
    <button id="undo" data-i18n="shell:undo"></button><button id="redo" data-i18n="shell:redo"></button>
  </header>
  <nav data-i18n-aria-label="shell:addTools">
${toolMarkup}
  </nav>
  <main>
    <section id="workspace" data-i18n-aria-label="shell:workspace">
      <svg id="canvas" xmlns="http://www.w3.org/2000/svg" role="img" data-i18n-aria-label="shell:canvas" tabindex="0">
        <defs><pattern id="dots" x="-12" y="-12" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="2" fill="#cbd5e1"/><path d="" fill="none" stroke="#cbd5e1" stroke-width="1" display="none"/></pattern></defs>
        <rect id="desk-background" width="100%" height="100%" fill="#f8fafc"/>
        <rect id="desk-wallpaper" width="100%" height="100%" fill="none"/>
        <rect id="desk-grid" width="100%" height="100%" fill="url(#dots)"/>
        <g id="viewport"><g id="objects"></g><g id="overlays"></g></g>
      </svg>
      <div id="empty"><span data-i18n="shell:emptyTitle"></span><small data-i18n="shell:emptyHint"></small></div>
      <div class="hint"><button id="hint-toggle" type="button" aria-controls="operation-hint" aria-expanded="true" data-i18n-aria-label="shell:hideHint" data-i18n-title="shell:hideHint">‹</button><span id="operation-hint" data-i18n="shell:operationHint"></span></div>
    </section>
    <aside>
${sidebarMarkup}
    </aside>
  </main>
  <footer>${pagesMode?'':'<span id="desk-file-status" hidden></span>'}<span id="message" role="status" data-i18n="shell:ready"></span></footer>
  <input id="file" type="file" accept="${imageTypes.join(',')}" hidden>
`;
translateUi(app);
groupToolbar(app.querySelector<HTMLElement>('nav')!);
const sidebarControls=createSidebar(app,!pagesMode&&!desktopMode,desktopMode);
const hintToggle=app.querySelector<HTMLButtonElement>('#hint-toggle')!;
const operationHint=app.querySelector<HTMLElement>('#operation-hint')!;
hintToggle.onclick=()=>{
  operationHint.hidden=!operationHint.hidden;
  const show=!operationHint.hidden;
  hintToggle.setAttribute('aria-expanded',String(show));
  hintToggle.textContent=show?'‹':'›';
  hintToggle.setAttribute('data-i18n-title',show?'shell:hideHint':'shell:showHint');
  hintToggle.title=t(show?'shell:hideHint':'shell:showHint');
  hintToggle.setAttribute('data-i18n-aria-label',show?'shell:hideHint':'shell:showHint');
  hintToggle.setAttribute('aria-label',hintToggle.title);
};
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => app.querySelector<T>(selector)!;
function updateHeaderLanguage() {
  headerIcon($<HTMLButtonElement>('#undo'), 'undo', t('undo'));
  headerIcon($<HTMLButtonElement>('#redo'), 'redo', t('redo'));
}
updateHeaderLanguage();
document.addEventListener(languageChangeEvent, updateHeaderLanguage);
const canvas = app.querySelector<SVGSVGElement>('#canvas')!;
installContextMenu(error=>notify(uiErrorMessage(error),true),(event,target)=>{
  if(!canvas.contains(target)||!canSwitchDesk())return;
  const generation=desk.documentGeneration,revision=desk.revision,epoch=sessionEpoch;
  const current=()=>sessionEpoch===epoch&&desk.documentGeneration===generation&&desk.revision===revision&&canSwitchDesk();
  if(textSelection.isActive()){
    if(!target.closest('.markdown-text[data-text-selection]'))return;
    const version=textSelection.generation();
    const valid=()=>current()&&textSelection.generation()===version;
    return {
      copy:!getSelection()?.isCollapsed&&(()=>{if(valid())document.execCommand('copy');}),
      selectAll:()=>{if(valid())textSelection.selectAll();},
    };
  }
  const point=world(event);
  const id=target.closest('[data-id]')?.getAttribute('data-id');
  if(id&&!desk.selected().includes(id)){desk.select([id]);render(false);}
  canvas.focus({preventScroll:true});
  getSelection()?.removeAllRanges();
  const selection=JSON.stringify(desk.selected());
  const valid=()=>current()&&!textSelection.isActive()&&JSON.stringify(desk.selected())===selection;
  return {
    ...(id||(!desktopMode&&desk.selected().length)?{copy:()=>{if(valid())document.execCommand('copy');}}:{}),
    paste:()=>{if(valid())return pasteFromToolbar(point);},
  };
},desktopMode?'application':'desk');
const deskBackground = createDeskBackground(canvas);
const originGuides=createOriginGuides(canvas,app.querySelector<HTMLElement>('#empty')!);
const viewport = app.querySelector<SVGGElement>('#viewport')!;
const dots = canvas.querySelector('#dots')!;
const objectsLayer = app.querySelector<SVGGElement>('#objects')!;
const overlays = app.querySelector<SVGGElement>('#overlays')!;
const drawnNodes = new Map<string, SVGGElement>();
// Browser (including Pages) and WebKitGTK share the same per-desk bitmap cache.
// Other desktop webviews keep their existing path pending platform tests.
let useBitmapUrls = !desktopMode;
// Chrome can retain decoded copies for every new URL during repeated delete/Undo.
const bitmapUndoGraceMs = desktopMode ? 0 : 1500;
let renderedScene: DeskObject[] = [];
const pinSeriesMap = new Map<string, Series>();
let renderedRounding = buildJunctionRounding([]);
const renderedById = new Map<string, DeskObject>();
const form = $<HTMLFormElement>('#properties');
form.querySelectorAll<HTMLButtonElement>('[data-wayfinder-mode]').forEach(button=>button.onclick=()=>{
  const control=form.elements.namedItem('wayfinderMode') as HTMLSelectElement;control.value=button.dataset.wayfinderMode!;control.dispatchEvent(new Event('change',{bubbles:true}));
});
form.querySelectorAll<HTMLButtonElement>('[data-link-display]').forEach(button=>button.onclick=()=>{const control=form.elements.namedItem('linkDisplay') as HTMLSelectElement;control.value=button.dataset.linkDisplay!;control.dispatchEvent(new Event('change',{bubbles:true}));});
$('#prop-head-selection').onclick=()=>{
  const control=form.elements.namedItem('propSelection') as HTMLSelectElement;
  control.value=control.value==='head'?'normal':'head';
  control.dispatchEvent(new Event('change',{bubbles:true}));
};
const propertyEditor = createPropertyEditor(form, desk, operations => {
  execute(operations); render(); notify(t('messages:revisionObjects',{revision:desk.revision,count:desk.summary().count}));
}, message => notify(message, true));
const updatePropertyDecorations=createPropertyDecorations(form);
let camera=sessions.active.camera;
const bhDeletion = new BhDeletion();
const humanScroll = new HumanScrollGuard();
const cameraAnimator = new CameraAnimator();
const wayfinderTravel=new WayfinderTravel();
const wayfinderMap=createWayfinderMap(canvas);
const pinNavigation=createPinNavigation(canvas,startPinTravel);
const wayfinderNavigation=createWayfinderNavigation(canvas,startWayfinder);
let navigation:undefined|{runId:number;status:'moving'|'waiting'|'completed'|'cancelled'|'failed';mode:'move'|'tour';reason?:string;message?:string;point?:{x:number;y:number};choices?:{lineId:string;from:'start'|'end'}[];id?:string;lineId?:string;from?:'start'|'end';pinId?:string};
const cancelWayfinding=(reason:WayfinderStopReason='human')=>{wayfinderTravel.cancel(reason);wayfinderMap.cancel(reason);};
const wayfinderMarker=svg('g',{'pointer-events':'none','aria-hidden':'true','data-wayfinder-marker':''});viewport.append(wayfinderMarker);
const objectAnimator = new ObjectMoveAnimator();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const wheelZoom = new WheelZoom(()=>({...camera}),next=>{Object.assign(camera,next);cameraZoomed();});
const wheelPan = new WheelPan(()=>({...camera}),next=>{Object.assign(camera,next);cameraPanned();});
// Chromium emits Ctrl+wheel for trackpad pinch without a physical Ctrl key.
let physicalControl=false;
for(const type of ['keydown','keyup'] as const)window.addEventListener(type,event=>{physicalControl=event.ctrlKey;},true);
window.addEventListener('blur',()=>{physicalControl=false;});
document.addEventListener('visibilitychange',()=>{if(document.hidden)physicalControl=false;});
const stopCamera = (event?:Event) => {
  if(event&&wayfinderMap.contains(event.target))return;
  const zoomButton=event?.target instanceof Element&&event.target.closest('#zoom-in,#zoom-out')
    && (['pointerdown','touchstart','click'].includes(event.type)||event instanceof KeyboardEvent&&['Enter',' '].includes(event.key));
  if(!zoomButton&&!(event instanceof WheelEvent&&event.target instanceof Node&&canvas.contains(event.target)))wheelZoom.stop();
  if(!(event instanceof WheelEvent&&event.target instanceof Node&&canvas.contains(event.target)))wheelPan.stop();
  const escapeTravel=event instanceof KeyboardEvent&&event.key==='Escape'&&(navigation?.status==='moving'||navigation?.status==='waiting');
  cancelWayfinding(document.hidden?'hidden':'human');cameraAnimator.cancel('Human interaction or viewport change');objectAnimator.finish();
  // Escape stops a journey once; do not then clear selection and overwrite the stop notice.
  if(escapeTravel)event!.stopPropagation();
};
for (const event of ['pointerdown', 'touchstart', 'keydown', 'click', 'input']) {
  // Text selection consumes window-capture keys; stop motion before that handler.
  (event==='keydown'?window:document).addEventListener(event, stopCamera, { capture: true, passive: true });
}
window.addEventListener('resize', stopCamera);
new ResizeObserver(()=>stopCamera()).observe(canvas);
document.addEventListener('visibilitychange', stopCamera);
window.addEventListener('pagehide', stopCamera);
reducedMotion.addEventListener('change', stopCamera);
// Capture before canvas zoom handlers; never cancel or delay the human input itself.
app.addEventListener('wheel', event => { stopCamera(event); humanScroll.record(); }, { capture: true, passive: true });
document.addEventListener('scroll', () => { stopCamera(); humanScroll.record(); }, { capture: true, passive: true });
const cameraSize = () => ({ width: canvas.clientWidth, height: canvas.clientHeight });
function animateCamera(target: typeof camera, options: AnimationOptions) {
  wheelZoom.stop();
  wheelPan.stop();
  cancelWayfinding('superseded');
  if (document.hidden) throw new Error('Camera action cancelled: desk is hidden; do not retry automatically.');
  return cameraAnimator.run({ ...camera }, target, cameraSize(), next => {
    Object.assign(camera, next);
    cameraChanged(); drawSelection();
  }, reducedMotion.matches ? { durationMs: 0 } : options);
}
const cameraControls = {
  wayfinderStart:(input:WayfinderStartInput)=>beginWayfinder(input),
  get: () => ({...cameraView(camera,cameraSize()),...(navigation?{navigation:structuredClone(navigation)}:{})}),
  async move(input: CameraMove) {
    const next = movedCamera(camera, cameraSize(), input);
    await animateCamera(next.camera, input);
    return { ...cameraView(camera, cameraSize()), ...(navigation?{navigation:structuredClone(navigation)}:{}),zoomClamped: next.zoomClamped };
  },
};
let space = false;

let busy = false;
let pinVisibility: PinVisibility = 'all';
let gridEnabled = true;
function gridPosition(point: { x: number; y: number }) {
  const grid = desk.settingsSnapshot().grid;
  return grid.enabled ? gridPoint(point, grid) : point;
}
let gesture: Gesture | null = null;
let alignmentPanel: ReturnType<typeof createAlignmentPanel> | undefined;
let textListPanel:ReturnType<typeof createTextListPanel>|undefined;
let imageTrim:ReturnType<typeof createImageTrim>|undefined;
let alignmentClick: {id:string;pointerId:number;x:number;y:number}|undefined;
const colorControls = createColorControls($('#color-controls'), operations => {
  if (busy || !operations.length) return;
  attempt(() => execute(operations));
}, '', { commonOnly: true });
const editor = createInlineEditor($('#workspace'), viewport, (object, patch, fresh) => {
  execute([fresh ? { kind: 'add', object: { ...object, ...patch } } : { kind: 'update', id: object.id, patch }], fresh ? 'desk' : 'exact');
  if (fresh) desk.select([object.id]);
  render();
}, () => drawSelection(), target => target instanceof Element && !!target.closest('#desk-menu, #desk-menu-panel'));
const textSelection = createTextSelection(canvas, {
  canStart: () => !busy && !gesture && !space && !editor.isActive() && !identityControls.isEditing() && !lineInput.isActive() && !doodleEditor.isActive() && !captureCamera.isActive() && !imageTrim?.isActive() && !isConfirmDialogOpen(),
  enter: (id, pointerId) => {
    if (editor.isActive() || gesture && gesture.mode !== 'move') return false;
    gesture = null; busy = false;
    if (pointerId !== undefined && canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    desk.select([id]); render(false); return true;
  },
  announce: message => notify(message),
  changed: () => drawSelection(),
});
const aiTextSelection = createAiTextSelection(desk, id => drawnNodes.get(id), textSelection,
  () => !busy && !gesture && !textSelection.isInteracting() && !editor.isActive() && !identityControls.isEditing() && !lineInput.isActive() && !doodleEditor.isActive() && !captureCamera.isActive() && !imageTrim?.isActive() && !isConfirmDialogOpen() && !deskFiles.isBusy());
const authoring = createAuthoring(desk, $('#authoring-tools'), $('#series-panel'), $<HTMLButtonElement>('#numbering'), $<HTMLButtonElement>('#selection-mode'), (operations, selectId) => {
  if (!busy && !editor.isActive()) attempt(() => { execute(operations, selectId ? 'desk' : 'exact'); if (selectId) desk.select([selectId]); });
}, newPartPoint,notify,{choose:()=>floating?.refresh()});
const formatControls = createFormatControls(desk, $('#authoring-tools'), operations => {
  if (busy || editor.isActive()) throw new Error(t('messages:finishFormat'));
  execute(operations); render();
}, notify);
const toneControls=createToneControls(desk,$('#authoring-tools'),$('#color-controls'),operations=>{
  if(busy||gesture||editor.isActive())return;
  attempt(()=>{execute(operations);render();});
});
const editActions = document.createElement('div'); editActions.className = 'toolbar-edit-actions';
editActions.setAttribute('role', 'group'); uiAttribute(editActions,'aria-label','messages:editGroup');
for (const [id, icon, label] of [['front', '▣↑', t('messages:front')], ['forward', '↑', t('messages:forward')], ['backward', '↓', t('messages:backward')], ['back', '▣↓', t('messages:back')]] as const) {
  const button = document.querySelector<HTMLButtonElement>(`#${id}`) ?? document.createElement('button');
  button.id = id; button.type = 'button';
  iconButton(button, icon, label);
  uiAttribute(button, 'title', `messages:${id}`);
  uiAttribute(button, 'aria-label', `messages:${id}`);
  editActions.append(button);
}
const animatedDeleteButton=document.createElement('button');animatedDeleteButton.id='delete-animated';animatedDeleteButton.type='button';
iconButton(animatedDeleteButton,'×',t('messages:animatedDelete'));
animatedDeleteButton.onclick=()=>animateDelete(DELETE_MODES[Math.floor(Math.random()*DELETE_MODES.length)]);
editActions.append(animatedDeleteButton);
editActions.append($('#reaction-controls'), $('#grid-snap')); $('.toolbar-parts').append(editActions);
const lockControls = createLockControls($('#grid-snap'), form, () => {
  if (busy || editor.isActive() || !desk.selected().length) return;
  attempt(() => {
    const scene = desk.snapshot();
    const objects = [...new Set(desk.selected().flatMap(id => fileGroup(scene,id).map(object => object.id)))].map(id => desk.get(id));
    const operations = lockOperations(objects, lockSelectionState(objects).nextLocked);
    if (operations.length) execute(operations);
  });
});
const captureCamera=createCaptureCamera(desk,canvas,camera,()=>{cameraChanged();drawSelection();},id=>pinDescriptionVisible(desk.get(id)),notify,target=>animateCamera(target,{}));
const captureButton=document.createElement('button');captureButton.id='camera-capture';captureButton.type='button';iconButton(captureButton,'▣',t('messages:camera'));$('#mouse-lock').after(captureButton);
captureButton.onclick=()=>{if(busy||gesture||editor.isActive()||identityControls.isEditing()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive()||lineInput.isActive()||isConfirmDialogOpen())return;stopCamera();void captureCamera.open();};
$('#numbering-settings').after($('#label-descriptions'));
$('main').append($('.toolbar-view'));
// A focused view control consumes Space as a button. On the canvas it starts a pan.
$('.toolbar-view').addEventListener('keydown',event=>{
  if(event.code==='Space'&&event.target instanceof HTMLButtonElement)event.stopPropagation();
});
const activityLed = createActivityLed($('footer'));
const centerViewButton=document.createElement('button');centerViewButton.id='view-center';centerViewButton.type='button';
iconButton(centerViewButton,'',t('messages:originCenter'));$('#fit-controls').after(centerViewButton);
centerViewButton.onclick=()=>{void cameraControls.move({center:{x:0,y:0}}).catch(error=>{
  if(!(error instanceof Error&&error.message.startsWith('Camera animation cancelled:')))notify(uiErrorMessage(error),true);
});};
const bellControls=createBellControls(centerViewButton,$('footer'),note=>recovery.ringBell(desk.selected(),note),notify);
const reactionControls = createReactionControls($('#reaction-controls'), () => desk.selected().map(id => desk.get(id)), operations => {
  if(!busy&&!gesture&&!editor.isActive()&&operations.length)try{execute(operations);renderDecorations(operations.map(op=>'id' in op?op.id:''));notify(t('badges:updated'));}catch(error){notify(uiErrorMessage(error),true);}
});
const reactionSizeControls=createReactionSizeControls(form,()=>desk.selected().map(id=>desk.get(id)),operations=>{if(!busy&&!editor.isActive())attempt(()=>execute(operations));},notify);
const stampContainer = document.createElement('div'); stampContainer.id = 'stamp-controls'; editActions.insertBefore(stampContainer, $('#reaction-controls'));
let stampPressIds=new Set<string>(),stampPressGeneration='',stampPressTimer:ReturnType<typeof setTimeout>|undefined,stampPressSerial=0;
const compactStamp=(id:string)=>desk.selected().includes(id)&&!(stampPressGeneration===desk.documentGeneration&&stampPressIds.has(id));
const stampControls = createStampControls(stampContainer, () => desk.selected().map(id => desk.get(id)), operations => {
  if(busy||gesture||editor.isActive()||!operations.length)return false;
  try{
    execute(operations);
    const previousPressIds=[...stampPressIds];
    clearTimeout(stampPressTimer);stampPressIds=new Set(operations.flatMap(op=>op.kind==='update'&&op.patch.stamp?[op.id]:[]));stampPressGeneration=desk.documentGeneration;
    const serial=++stampPressSerial,ids=[...stampPressIds],generation=stampPressGeneration;
    renderDecorations([...previousPressIds,...operations.map(op=>'id' in op?op.id:'')]);
    if(ids.length)requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(serial!==stampPressSerial||generation!==desk.documentGeneration)return;
      stampPressTimer=setTimeout(()=>{stampPressIds.clear();if(!gesture&&generation===desk.documentGeneration)renderDecorations(ids);},1600);
    }));
    notify(t('messages:stampUpdated'));return true;
  }catch(error){notify(uiErrorMessage(error),true);return false;}
});
const propContainer = document.createElement('div'); propContainer.id = 'prop-controls'; $('#reaction-controls').after(propContainer);
const propControls=createPropControls(propContainer, (preset, src) => {
  if (busy || editor.isActive()) throw new Error(t('messages:finishProp'));
  attempt(() => newObject('prop', { src, text: preset.name, width: preset.width, height: preset.height }));
}, notify);
$('#clipboard').before(stampContainer, $('#reaction-controls'), propContainer);
const formatGroup=document.createElement('div');formatGroup.className='toolbar-format-group';formatGroup.setAttribute('role','group');uiAttribute(formatGroup,'aria-label','messages:formatGroup');
const deskOptions=document.createElement('div');deskOptions.className='toolbar-options-group';deskOptions.setAttribute('role','group');uiAttribute(deskOptions,'aria-label','messages:deskOptions');
deskOptions.append($('#numbering-settings'),$('#label-descriptions'),$('#grid-snap'),$('#mouse-lock'),captureButton);
formatGroup.append(...$('#authoring-tools').children);
editActions.prepend($('#clipboard'));uiAttribute(editActions,'aria-label','messages:editActions');
$('#authoring-tools').append(formatGroup,editActions,deskOptions);
const wayfinderCreate=document.createElement('button');wayfinderCreate.id='wayfinder-create';wayfinderCreate.type='button';iconButton(wayfinderCreate,'',t('messages:wayfinder'));
$('.pin-series-tools').after(wayfinderCreate);
wayfinderCreate.onclick=()=>{if(!busy&&!editor.isActive())attempt(()=>newObject('wayfinder',{fill:'#dcfce7',fillOpacity:1,stroke:'#166534',text:t('creation:wayfinder')}));};
const clipCreate=document.createElement('button');clipCreate.id='clip-create';iconButton(clipCreate, '', t('messages:clip'));uiAttribute(clipCreate,'title','messages:clipHint');
clipCreate.onclick=()=>{if(!busy&&!editor.isActive())attempt(()=>{
  const operations=bundleOperations(desk.snapshot(),desk.selected());
  if(operations.length){execute(operations);const last=operations[0];if(last.kind==='add')desk.select([last.object.id]);}
  else if(!desk.selected().length)newObject('clip',{clipMembers:[],clipSize:64,clipAutoSize:true,clipOffset:32,clipStyle:'binder',fill:'#26313d'});
});};
app.querySelector('[data-add="text"]')!.after(clipCreate);
const fileCreate=document.createElement('button');fileCreate.id='file-create';iconButton(fileCreate,'',t('messages:clearFolder'));uiAttribute(fileCreate,'title','messages:fileHint');
fileCreate.onclick=()=>{if(!busy&&!editor.isActive())attempt(()=>{const operations=fileCreateOperations(desk.snapshot(),desk.selected(),desk.settingsSnapshot().grid,t('messages:clearFolder'));execute(operations);const add=operations.find(op=>op.kind==='add');if(add?.kind==='add')desk.select([add.object.id]);});};clipCreate.after(fileCreate);
const rulerCreate=document.createElement('button');rulerCreate.id='ruler-create';iconButton(rulerCreate,'',t('messages:ruler'));uiAttribute(rulerCreate,'title','messages:rulerHint');
rulerCreate.onclick=()=>{if(!busy&&!editor.isActive())attempt(()=>{const operations=rulerCreateOperations(desk.snapshot(),desk.selected(),newPartPoint(),t('messages:ruler'));execute(operations,'exact');const op=operations[0];if(op.kind==='add')desk.select([op.object.id]);});};fileCreate.after(rulerCreate);
const thinkingMode = createThinkingMode($('header'), () => { objectAnimator.finish(); cameraAnimator.cancel('Human-only thinking mode'); desk.point([]); drawSelection(); }, notify);
thinkingMode.bindSession(sessions.active);
const identityControls = createDeskIdentityControls($('header'), desk,
  () => !floating?.blocked() && !busy && !gesture && !editor.isActive(), () => render(false), notify);
function refreshLoadedDesk(){
  bhDeletion.stop();objectAnimator.finish();cancelWayfinding('changed');cameraAnimator.cancel('Desk contents replaced');
  partClipboard.clear();render();fitView(desk.selected());
}
const deskFiles=createDeskFileControls($('header'), desk, refreshLoadedDesk,
  () => !floating?.blocked() && !busy && !gesture && !editor.isActive() && !identityControls.isEditing(),
  () => {objectAnimator.finish();return deskPdf(desk,canvas,id=>pinDescriptionVisible(desk.get(id)));},
  createFileHost({base:()=>desk.filePath??document.baseURI,validatePath:(path,sessionId)=>{if(sessions.all().some(session=>session.desk.sessionId!==sessionId&&session.desk.filePath===path))throw Error(t('files:alreadyOpenPath'));},browser:request=>recovery.fileRequest(request)}),
  (path,name)=>newObject('link',{deskPath:path,text:name,width:360,height:72}),pagesMode,
  () => {objectAnimator.finish();return deskPng(desk,canvas,id=>pinDescriptionVisible(desk.get(id)));},{download:!desktopMode,desktop:desktopMode,openDesktopDocument:desktopMode?openDesktopDocument:undefined,prepareDocument:target=>{if(nativeComposition){notify(t('desktop:finishComposition'),true);return false;}if(target!==desk&&propertyEditor.isEditing()){notify(t('files:desktopSwitchBusy'),true);return false;}return propertyEditor.commitPending();},preview:format=>{objectAnimator.finish();return openDesktopExport(deskExportPreview(desk,canvas,id=>pinDescriptionVisible(desk.get(id)),format),format);},onSaved:()=>{deskTabs?.refresh();refreshFileStatus();}});
if(!desktopMode&&!pagesMode)linkOptions($('[data-add=link]'),deskFiles.placeLink,error=>notify(uiErrorMessage(error),true),deskFiles.history);
if(!desktopMode)createUiThemeButton($('header'));else watchStyle();
const deskMenu = createDeskMenu($('header'), {
  desk,
  canOpen(){
    if(!canSwitchDesk()){notify(t('messages:finishSettings'),true);return false;}
    textSelection.exit();return true;
  },
  apply(operations){
    if (busy || gesture || editor.isActive()) { notify(t('messages:finishSettings'), true); deskMenu.refresh(); return; }
    attempt(() => {
      execute(operations);
      if(operations.some(op=>op.kind==='fonts_update'))saveFontDefaults(desk.settingsSnapshot().fonts!);
    });
  },
  preview:patch=>deskBackground.update({...desk.settingsSnapshot().background,...patch}),
  bhPreview(){
    if (busy || gesture || editor.isActive()) { notify(t('messages:finishExperiment'), true); return; }
    void rasterPointedCard(desk, id => drawnNodes.get(id)).then(raster => openBhPreview(raster.dataUrl))
      .catch(error => notify(uiErrorMessage(error), true));
  },
  canChangeLanguage:() => !busy && !gesture && !editor.isActive() && !identityControls.isEditing()
    && !lineInput.isActive() && !doodleEditor.isActive() && !captureCamera.isActive() && !imageTrim?.isActive() && !isConfirmDialogOpen(),
});
let agents:ReturnType<typeof desktopAgents>|undefined;
let objectFilterState=readObjectFilter(app);
function objectListIncludes(object:DeskObject){return objectFilterIncludes(object,renderedScene,objectFilterState);}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}
if(desktopMode){
 configureMediaViewer({open:object=>openDesktopMedia(object,desk.revision),report:error=>notify(uiErrorMessage(error),true)});
 installDesktopLinks(error=>notify(uiErrorMessage(error),true));
 uiText($('#open-url span'),'desktop:openBrowser');
}
function notify(message: string, error = false) { $('#message').removeAttribute('data-i18n'); $('#message').textContent = message; $('#message').classList.toggle('error', error); }
function applyHumanAction(action: () => void) {
  if(floating?.blocked()&&!floatingActionDepth)throw Error(t('files:desktopSwitchBusy'));
  action(); render(); notify(t('messages:revisionObjects',{revision:desk.revision,count:desk.summary().count}));
}
function attempt(action: () => void) {
  try { applyHumanAction(action); }
  catch (error) { notify(uiErrorMessage(error), true); }
}
function execute(operations: Operation[], snap: 'desk' | 'exact' = 'exact') { if(floating?.blocked()&&!floatingActionDepth)throw Error(t('files:desktopSwitchBusy'));desk.execute({ actor: 'human', operations, snap }); }
function screen(event: MouseEvent) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}
function world(event: MouseEvent) {
  const p = screen(event);
  return { x: (p.x - camera.x) / camera.zoom, y: (p.y - camera.y) / camera.zoom };
}
function positionCamera(background = desk.settingsSnapshot().background) {
  const transform = `translate(${camera.x} ${camera.y}) scale(${camera.zoom})`;
  originGuides.update(background,camera);
  viewport.setAttribute('transform', transform);
  dots.setAttribute('patternTransform', transform);
  deskBackground.move(transform);
  editor.reposition();
  deskOverview.cameraChanged();
}

// At constant scale the whole scene, including selections and badges, moves as a unit.
// Only controls outside the SVG and the floating tools' insertion point need updating.
function cameraPanned() {
  positionCamera();
  const ids = desk.selected();
  const single = ids.length === 1 ? renderedById.get(ids[0]) : undefined;
  if (single?.type === 'label' || single?.type === 'wayfinder') updateNavigation(single, renderedScene);
  floating?.refresh();
}

function cameraZoomed() {
  $('#zoom-reset .tool-icon').textContent = zoomCaption(camera.zoom);
  refreshPinPresentation('zoom');
  positionCamera();
  drawSelectionOverlays(undefined, renderedScene);
  floating?.refresh();
}

function cameraChanged() {
  const {background, grid} = desk.settingsSnapshot();
  deskBackground.update(background);
  applyTitleBackground($('header'),background.titleBackground);
  dots.setAttribute('width', String(grid.interval)); dots.setAttribute('height', String(grid.interval));
  dots.setAttribute('x', String(grid.origin.x - grid.interval / 2)); dots.setAttribute('y', String(grid.origin.y - grid.interval / 2));
  dots.querySelector('circle')!.setAttribute('cx', String(grid.interval / 2));
  dots.querySelector('circle')!.setAttribute('cy', String(grid.interval / 2));
  const gridLines=background.gridStyle==='lines',gridColor=background.gridColor??'#cbd5e1';
  dots.querySelector('circle')!.setAttribute('fill',gridColor);dots.querySelector('circle')!.setAttribute('display',gridLines?'none':'inline');
  const gridPath=dots.querySelector('path')!;gridPath.setAttribute('d',`M ${grid.interval/2} 0 V ${grid.interval} M 0 ${grid.interval/2} H ${grid.interval}`);gridPath.setAttribute('stroke',gridColor);gridPath.setAttribute('display',background.gridStyle!=='dots'&&background.gridStyle!==undefined?'inline':'none');
  $('#zoom-reset .tool-icon').textContent = zoomCaption(camera.zoom);
  refreshPinPresentation();
  positionCamera(background);
}
function zoom(factor: number, center = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }) {
  wheelPan.stop();
  wheelZoom.zoom(factor,center,reducedMotion.matches);
}
function pinMode(object: DeskObject): PinVisibility {
  if (object.type !== 'label') return 'all';
  const series = pinSeriesMap.get(object.seriesId!);
  return effectivePinVisibility(pinVisibility, series?.visibility ?? 'all');
}
function pinIsVisible(object: DeskObject) { return pinMode(object) !== 'hidden'; }
function pinDescriptionVisible(object: DeskObject) { return pinMode(object) === 'all'; }
function connectorForView(object: DeskObject): DeskObject {
  return connectedObjectForView(object,renderedScene,camera.zoom);
}
function refreshPinPresentation(change: 'scene' | 'zoom' = 'scene') {
  renderedRounding = buildJunctionRounding(renderedScene.map(connectorForView));
  for (const object of renderedScene) {
    const pinCallout = object.callout?.binding && renderedById.get(object.callout.binding.objectId)?.type === 'label';
    // Ordinary decorations inherit the viewport scale. Redraw the entire group of
    // badges together when one is fixed so their paint order never changes.
    if (change === 'zoom' && !pinCallout && object.type !== 'label' && !isConnector(object)
      && !object.reactionFixed && !object.stickers?.fixed) continue;
    const node = drawnNodes.get(object.id);
    if (!node) continue;
    if (pinCallout) {
      const path = node.querySelector('.text-callout');
      const visual = connectorForView(object);
      path?.setAttribute('d', calloutPath(visual)); drawCalloutLeader(node, visual);
    }
    if (object.type === 'label') node.setAttribute('transform', pinTransform(object, camera.zoom));
    else if (isConnector(object)) {
      const visual = connectorForView(object);
      node.setAttribute('transform', `translate(${visual.x} ${visual.y})`);
      node.replaceChildren(); drawConnector(node, visual, camera.zoom, renderedRounding.get(object.id));
    }
    drawReactions(node, connectorForView(object), pinDescriptionVisible(object), camera.zoom);
    updateQrCardLayout(node,object,camera.zoom);
    drawStickers(node, object, camera.zoom);
  }
}
function drawPinThreads(scene: DeskObject[]) {
  objectsLayer.querySelectorAll('[data-pin-thread]').forEach(node => node.remove());
  for (const series of pinSeriesMap.values()) {
    const thread = series.thread;
    if (!thread.enabled || !thread.visible || effectivePinVisibility(pinVisibility, series.visibility) === 'hidden') continue;
    const pins = pinThreadMembers(scene, series);
    if (pins.length < 2) continue;
    const first = scene.find(object => object.type === 'label' && object.seriesId === series.id);
    const before = first && drawnNodes.get(first.id);
    if (!before) continue;
    const points = pins.map(object => `${object.x + object.width / 2},${object.y + object.height}`).join(' ');
    const path = svg('polyline', { points, fill: 'none', stroke: thread.color, 'stroke-width': thread.width,
      'stroke-opacity': thread.opacity, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      ...(thread.fixedWidth?{'vector-effect':'non-scaling-stroke'}:{}), 'pointer-events': 'none', 'data-pin-thread': series.id });
    if (thread.dash !== 'solid') path.setAttribute('stroke-dasharray', thread.dash === 'dashed'
      ? `${thread.width * 4} ${thread.width * 3}` : `${thread.width} ${thread.width * 2}`);
    objectsLayer.insertBefore(path, before);
  }
}
function drawObject(object: DeskObject) {
  if(!object.cutout){drawObjectRaw(object);return;}
  const group=svg('g',{transform:`translate(${object.x} ${object.y})`,'data-id':object.id,'data-locked':String(!!object.locked)});
  drawCutout(group,object,source=>{drawObjectRaw(source);return objectsLayer.lastElementChild as SVGGElement;});
  if(object.type!=='text')drawOpenLink(group,object);
  drawReactions(group,object,pinDescriptionVisible(object),camera.zoom);
  drawStickers(group,object,camera.zoom);
  drawnNodes.set(object.id,group);objectsLayer.append(group);
}
function drawObjectRaw(object: DeskObject) {
  if (!pinIsVisible(object)) return;
  object = connectorForView(object);
  const { width: w, height: h } = object;
  const group = svg('g', { transform: object.type === 'label' ? pinTransform(object, camera.zoom) : `translate(${object.x} ${object.y})`,
    'data-id': object.id, 'data-locked': String(!!object.locked), ...(headSelectedProp(object)?{'pointer-events':'none'}:{}) });
  drawnNodes.set(object.id, group);
  if (isConnector(object)) {
    drawConnector(group, object, camera.zoom, renderedRounding.get(object.id)); drawReactions(group, object, pinDescriptionVisible(object), camera.zoom);
    objectsLayer.append(group); return;
  }
  const style = { fill: toneFill(group,object), 'fill-opacity': toneFillOpacity(object), stroke: object.stroke, 'stroke-width': object.strokeWidth };
  const shape = object.type === 'label' ? object.labelShape : object.type;
  if (shape === 'rect' || shape === 'roundedRect') group.append(svg('rect', { width: w, height: h,
    rx: shape === 'roundedRect' ? Math.min(object.cornerRadius, w / 2, h / 2) : 0, ...style }));
  if (shape === 'ellipse') group.append(svg('ellipse', { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2, ...style }));
  if (shape === 'pin') group.append(svg('path', { d: pinPath(w, h), ...style, 'stroke-linejoin': 'round', class: 'pin-frame' }));
  if (object.type === 'label' && shape === 'text') {
    group.append(svg('rect', { width: w, height: h, fill: 'transparent' }));
    const text = svg('text', { x: w / 2, y: h / 2, fill: object.textColor, 'font-size': object.fontSize,
      'text-anchor': 'middle', 'dominant-baseline': 'middle', 'pointer-events': 'none' });
    text.textContent = object.text; group.append(text);
  }
  const extraShape = shapePaths(object.type, w, h);
  if (extraShape) {
    group.append(svg('path', { d: extraShape.outline, ...style, class: 'diagram-shape', 'stroke-linejoin': 'round' }));
    if ('detail' in extraShape && extraShape.detail) group.append(svg('path', { d: extraShape.detail, fill: 'none', stroke: object.stroke, 'stroke-width': object.strokeWidth, 'pointer-events': 'none' }));
  }
  drawShapeText(group, object);
  drawLabelDescription(group, object, pinDescriptionVisible(object));
  if (object.type === 'text') {
    group.append(object.callout
      ? svg('path', { d: calloutPath(object), ...style, class: 'text-callout' })
      : svg('rect', { width: w, height: h, rx: Math.min(object.cornerRadius, w / 2, h / 2), ...style }));
    if (object.callout) drawCalloutLeader(group, object);
    drawMarkdown(group, object);
    drawStamp(group, object, compactStamp(object.id));
  }
  if (['link', 'web', 'image', 'svg', 'mermaid', 'wireloom', 'qrcode', 'prop'].includes(object.type)) {
    if (object.type === 'prop') {
      // Head mode leaves the artwork transparent to pointer hit testing.
      group.append(svg('rect', { width: w, height: headSelectedProp(object)?Math.min(IMAGE_TITLE_HEIGHT,h):h, fill: 'transparent', stroke: 'none', 'pointer-events': 'all', 'data-prop-body': '' }));
      group.append(svg('rect', { width: w, height: Math.min(IMAGE_TITLE_HEIGHT, h), rx: 6, fill: '#ffffff', stroke: '#94a3b8', 'data-prop-title': '' }));
    } else if(object.doodle){
      group.append(svg('rect',{width:w,height:h,rx:6,fill:'transparent',stroke:'#94a3b8','data-doodle-frame':''}),svg('rect',{width:w,height:Math.min(h,IMAGE_TITLE_HEIGHT),fill:'#ffffff','data-doodle-title':''}));
    } else group.append(svg('rect', { width: w, height: h, rx:isUrlLink(object)&&object.linkDisplay!=='qr'?Math.min(object.cornerRadius,w/2,h/2):6, ...(isUrlLink(object)&&object.linkDisplay!=='qr'?style:{fill:'#ffffff',stroke:'#94a3b8'}) }));
    if(object.deskPath)drawDeskLinkIcon(group,object);
    const title = svg('text', { x: object.deskPath?42:isUrlLink(object)?36:12, y: 23, 'font-size': 14, fill: '#1d4ed8' });
    title.textContent = (object.text || object.deskPath || object.url || '').slice(0, Math.max(0, Math.floor((w - (object.deskPath?82:isUrlLink(object)?76:52)) / 8))); group.append(title);
    if (['image', 'svg', 'prop'].includes(object.type) && h > IMAGE_TITLE_HEIGHT) {
      // SVG stays in an image context, never inserted as executable markup.
      const image = svg('image', { y: IMAGE_TITLE_HEIGHT, width: w, height: h - IMAGE_TITLE_HEIGHT, preserveAspectRatio: 'xMidYMid meet' });
      const src = object.doodle ? doodleSource(object.doodle,w,Math.max(1,h-IMAGE_TITLE_HEIGHT)) : object.src!;
      if (sessions.active.bitmaps && object.type === 'image') sessions.active.bitmaps.display(image, src);
      else image.setAttribute('href', src);
      group.append(image);
    }
    if (object.type === 'web' && h > 40) {
      const foreign = svg('foreignObject', { x: 0, y: 34, width: w, height: h - 34 });
      const iframe = document.createElement('iframe');
      iframe.src = object.url!; if(object.text)iframe.title=object.text;else uiAttribute(iframe,'title','messages:webPage');
      iframe.setAttribute('sandbox', 'allow-scripts'); iframe.referrerPolicy = 'no-referrer';
      iframe.loading = 'lazy'; iframe.style.pointerEvents = 'none';
      foreign.append(iframe); group.append(foreign);
    }
    if (object.type === 'mermaid') drawMermaidCard(group, object);
    if (object.type === 'wireloom') drawWireloomCard(group, object);
    if(object.type==='qrcode')drawQrCard(group,object,camera.zoom);
    if(isUrlLink(object))drawLinkDisplay(group,object,camera.zoom);
    drawOpenLink(group, object, path=>{void deskFiles.open(path);});
  }
  if(object.type==='wayfinder')drawWayfinder(group,object,renderedScene);
  if(object.type==='file'){drawClearFile(group,object);drawStamp(group,object,compactStamp(object.id));}
  if(object.type==='ruler')drawRuler(group,object);
  if(object.type==='clip') drawClip(group,object,renderedById.get(object.clipMembers?.[0] ?? ''));
  drawReactions(group, object, pinDescriptionVisible(object), camera.zoom);
  drawStickers(group, object, camera.zoom);
  objectsLayer.append(group);
}
function updateNavigation(single: DeskObject | undefined, scene: DeskObject[]) {
  const travelling = navigation?.status === 'moving' || navigation?.status === 'waiting';
  const pin = single?.type === 'label' && pinIsVisible(single) ? single : undefined;
  const series = pin && pinSeriesMap.get(pin.seriesId!);
  pinNavigation.update(editor.isActive() ? undefined : pin, pin && series ? pinNeighbours(scene,series,pin.id) : undefined, camera, travelling);
  wayfinderNavigation.update(single?.type === 'wayfinder' ? single : undefined, scene, camera, travelling);
}
function drawSelection(preview?: DeskObject[], scene = preview, refreshStamps=true) {
  for (const object of refreshStamps ? scene ?? renderedScene : []) {
    const node = drawnNodes.get(object.id);
    if (node && ['text','file'].includes(object.type) && (object.stamp || node.querySelector('[data-stamp]'))) {
      const source=object.cutout?node.querySelector<SVGGElement>('[data-cutout-source]'):node;
      if(source)drawStamp(source,object.cutout?cutoutSourceObject(object):object,compactStamp(object.id));
    }
  }
  textListPanel?.refresh();
  alignmentPanel?.refresh();floating?.refresh();
  $<HTMLButtonElement>('#clear-ai-pointing').disabled = desk.pointed().length === 0;
  const fit = $('#fit'),count=desk.selected().length,fitSelection=$<HTMLButtonElement>('#fit-selection'),fitWidth=$<HTMLButtonElement>('#fit-width');
  uiAttribute(fit,'title','shell:fitAll');uiAttribute(fit,'aria-label','shell:fitAll');
  uiText(fit.querySelector('.tool-caption')!,'shell:fitAllCaption');
  fitSelection.disabled=count===0;
  uiAttribute(fitSelection,'title','shell:fitSelectionTitle');uiAttribute(fitSelection,'aria-label','shell:fitSelectionTitle');
  uiText(fitSelection.querySelector('.tool-caption')!,'shell:fitSelection');
  fitWidth.disabled=count!==1;
  uiAttribute(fitWidth,'title','shell:fitWidthTitle');uiAttribute(fitWidth,'aria-label','shell:fitWidthTitle');
  uiText(fitWidth.querySelector('.tool-caption')!,'shell:fitWidthCaption');
  uiText(operationHint,textSelection.isActive()?(textSelection.blocksWheel()?'shell:touchTextSelectionHint':'shell:textSelectionHint'):'shell:operationHint');
  drawSelectionOverlays(preview, scene);
}

function drawSelectionOverlays(preview?: DeskObject[], scene?: DeskObject[]) {
  const colors = frameColors(desk.settingsSnapshot().background);
  overlays.replaceChildren();
  const selected = preview ?? desk.selected().map(id => scene?.find(object=>object.id===id) ?? desk.get(id));
  updateNavigation(selected.length === 1 ? selected[0] : undefined, scene ?? renderedScene);
  drawClipMembershipGuides(overlays, scene ?? renderedScene, selected.map(object => object.id), camera.zoom, colors.selection);
  for (const object of desk.pointed().map(id => scene?.find(object => object.id === id) ?? desk.get(id)).filter(pinIsVisible))
    drawAiPointing(overlays, [connectorForView(object)], camera.zoom, pinDescriptionVisible(object), colors.pointing);
  for (const source of selected.filter(pinIsVisible)) {
    const object = connectorForView(source);
    const selectionObject=headSelectedProp(object)?{...object,...propSelectionBounds(object)}:object;
    const filed=fileFor(scene??renderedScene,object.id);
    const selectingText = canvas.dataset.textSelection === object.id;
    if (!selectingText && object.locked && !filed) { drawLockedSelection(overlays, selectionObject, camera.zoom, pinDescriptionVisible(object), colors.selection); continue; }
    if (!filed && drawEndpointHandles(overlays, object, camera.zoom, selected.length === 1, colors.selection)) continue;
    const visual = labelVisualBounds(selectionObject, pinDescriptionVisible(object), camera.zoom);
    overlays.append(svg('rect', { x: visual.x - 3 / camera.zoom, y: visual.y - 3 / camera.zoom,
      width: visual.width + 6 / camera.zoom, height: visual.height + 6 / camera.zoom,
      fill: 'none', stroke: colors.selection, 'stroke-width': 1.5 / camera.zoom, 'stroke-dasharray': (selectingText ? [12, 4, 2, 4] : [5, 3]).map(value => value / camera.zoom).join(' '), 'pointer-events': 'none', 'data-human-selection': object.id }));
    if (!selectingText && selected.length === 1 && !filed && object.callout) overlays.append(svg('circle', {
      cx: object.callout.x, cy: object.callout.y, r: 6 / camera.zoom,
      fill: object.callout.binding ? '#16a34a' : colors.selection, stroke: '#fff', 'stroke-width': 1.5 / camera.zoom,
      'data-callout-tip': object.id, class: 'endpoint-handle',
    }));
    if (!selectingText && selected.length === 1 && !filed && object.type !== 'label' && object.type !== 'clip' && !headSelectedProp(object)) for (const handle of resizeHandles(object, camera.zoom)) overlays.append(svg('rect', {
      x: handle.x - 5 / camera.zoom, y: handle.y - 5 / camera.zoom,
      width: 10 / camera.zoom, height: 10 / camera.zoom, fill: colors.selection, stroke: '#fff',
      'stroke-width': 1 / camera.zoom, 'data-resize': object.id, 'data-resize-handle': handle.handle, class: 'resize-handle',
    }));
  }
  const referenceId=alignmentPanel?.referenceId();
  if(referenceId){
    const unit=alignmentUnits(scene??renderedScene,selected.map(o=>o.id)).find(u=>u.id===referenceId);
    if(unit){
      const ordinary=[...overlays.querySelectorAll<SVGRectElement>('[data-human-selection],[data-locked-selection]')].find(el=>(el.dataset.humanSelection??el.dataset.lockedSelection)===referenceId);
      const box=unit.box;
      const frame=ordinary&&!['clip','ruler','file'].includes(unit.object.type)?ordinary:svg('rect',{
        x:box.x-3/camera.zoom,y:box.y-3/camera.zoom,width:box.width+6/camera.zoom,height:box.height+6/camera.zoom,
        fill:'none',stroke:colors.selection,'stroke-width':1.5/camera.zoom,'pointer-events':'none'});
      if(frame!==ordinary){ordinary?.remove();overlays.append(frame);}
      frame.setAttribute('stroke-dasharray',`${5/camera.zoom} ${3/camera.zoom}`);
      frame.setAttribute('data-alignment-reference',referenceId);
      frame.style.setProperty('--alignment-dash-period',`${-8/camera.zoom}px`);
      frame.classList.add('alignment-reference');
    }
  }
}
let previousObjectListSelection = '';
let pendingObjectListSelection = false;
function drawMoveFrame(scene: DeskObject[], resizeMedia=false) {
  const previous = renderedScene;
  const hadRounding = renderedRounding.size > 0;
  renderedScene = scene;
  renderedById.clear(); for (const object of scene) renderedById.set(object.id, object);
  renderedRounding = buildJunctionRounding(scene.map(connectorForView));
  updateScenePreview(objectsLayer, scene, previous, drawObject, hadRounding || renderedRounding.size > 0,resizeMedia);
  refreshPinPresentation(); drawPinThreads(scene);
  drawSelection(scene.filter(object => desk.selected().includes(object.id)), scene,!resizeMedia);
}
/** Decoration edits preserve every card body and unrelated rendered object. */
function renderDecorations(ids:string[]){
  const updates=new Map<string,DeskObject>();
  for(const id of new Set(ids)){
    if(!id||!renderedById.has(id))continue;
    const object=desk.get(id),node=drawnNodes.get(id);updates.set(id,object);renderedById.set(id,object);
    if(!node)continue;
    const source=object.cutout?node.querySelector<SVGGElement>('[data-cutout-source]'):node;
    if(source)drawStamp(source,object.cutout?cutoutSourceObject(object):object,compactStamp(id));
    drawReactions(node,object,pinDescriptionVisible(object),camera.zoom);
    updateQrCardLayout(node,object,camera.zoom);
    drawStickers(node,object,camera.zoom);
  }
  renderedScene=renderedScene.map(object=>updates.get(object.id)??object);
  $('#revision').textContent=`rev. ${desk.revision}`;
  $<HTMLButtonElement>('#undo').disabled=!desk.summary().canUndo;$<HTMLButtonElement>('#redo').disabled=!desk.summary().canRedo;
  const selected=desk.selected().map(id=>desk.get(id));
  reactionControls.update(selected);stampControls.update(selected);stickerControls.update();
  refreshHistory();
  floating?.refresh();
}
function render(rebuild = true) {
  agents?.refresh();
  const families = fontFamilies(desk.settingsSnapshot().fonts);
  app.style.setProperty('--card-font-family', families.body);
  app.style.setProperty('--card-code-font-family', families.code);
  pinSeriesMap.clear();
  for (const series of desk.settingsSnapshot().series) pinSeriesMap.set(series.id, series);
  identityControls.refresh();
  deskMenu.refresh();
  if (rebuild) {
    textSelection.exit();
    objectsLayer.replaceChildren(); drawnNodes.clear();
    const objects = desk.snapshot(); renderedScene = objects;
    if (useBitmapUrls) sessions.active.bitmaps ??= new SceneBitmaps();
    sessions.active.bitmaps?.retain(objects, bitmapUndoGraceMs);
    renderedById.clear(); for (const object of objects) renderedById.set(object.id, object);
    renderedRounding = buildJunctionRounding(objects.map(connectorForView));
    desk.imageGeometry.observe(objects, undefined, sessions.active.bitmaps);
    objects.forEach(drawObject);
    drawPinThreads(objects);
  }
  deskOverview.setObjects(renderedScene.filter(pinIsVisible));
  gridEnabled = desk.settingsSnapshot().grid.enabled;
  $('#grid-snap').setAttribute('aria-pressed', String(gridEnabled));
  $('#empty').hidden = desk.summary().count > 0;
  cameraChanged(); drawSelection();
  $('#revision').textContent = `rev. ${desk.revision}`;
  $<HTMLButtonElement>('#undo').disabled = !desk.summary().canUndo;
  $<HTMLButtonElement>('#redo').disabled = !desk.summary().canRedo;
  const ids = desk.selected();
  colorControls.update(ids.map(id => desk.get(id)));
  reactionControls.update(ids.map(id => desk.get(id)));
  reactionSizeControls.update();
  stampControls.update(ids.map(id => desk.get(id)));
  authoring.update();toneControls.update();
  formatControls.update();
  $('#selected-label').removeAttribute('data-i18n');
  $('#selected-label').textContent = ids.length ? t('shell:selected', { count: ids.length, ids: ids.join(', ') }) : t('shell:nothingSelected');
  form.hidden = !ids.length;
  $<HTMLButtonElement>('#card-fit-text').hidden = true;
  if (!ids.length) propertyEditor.clear();
  if (ids.length) {
    propertyEditor.sync(ids.map(id=>desk.get(id)));
    updatePropertyDecorations();
  }
  const noCommon = ids.length > 1 && ![...form.elements].some(input => input instanceof HTMLInputElement || input instanceof HTMLSelectElement ? !input.disabled : false);
  $('#properties-empty').hidden = !noCommon;
  // Human measurement UI is paused; the read-only MCP tool remains available.
  $<HTMLButtonElement>('#text-measure').hidden = true;
  $('#text-measure-result').textContent = '';
  const link = $<HTMLAnchorElement>('#open-url'); link.hidden = true;
  if (ids.length === 1) {
    const object = desk.get(ids[0]);
    const fitText=$<HTMLButtonElement>('#card-fit-text');
    fitText.hidden=object.type!=='text';
    fitText.disabled=object.type!=='text'||!!object.cutout||(form.elements.namedItem('height') as HTMLInputElement).disabled;
    if (object.url&&!object.deskPath) { link.href = object.url; link.hidden = false; }
  }
  lockControls.update([...new Set(ids.flatMap(id => fileGroup(renderedScene,id).map(object => object.id)))].map(id => desk.get(id)));
  for (const id of ['#front', '#back', '#delete', '#delete-animated']) $<HTMLButtonElement>(id).disabled = !ids.length;
  for (const selector of ['#front', '#forward', '#backward', '#back']) {
    $<HTMLButtonElement>(selector).disabled = !ids.length || ids.some(id => {
      const file = fileFor(renderedScene, id);
      return !!file && file.id !== id || fileGroup(renderedScene, id).some(object => object.locked);
    });
  }
  fileCreate.disabled=!ids.length;
  bhDelete.refresh();cutoutControls.update();imageTrim?.update();
  stickerControls.update();
  $('#object-list').replaceChildren();
  const listObjects = desk.snapshot().reverse().filter(objectListIncludes);
  const seriesNames = new Map(desk.settingsSnapshot().series.map(series => [series.id, series.name]));
  $('#count').textContent = String(listObjects.length);
  listObjects.forEach(object => {
    const button = document.createElement('button'); button.className = 'object-row';
    button.classList.toggle('active', ids.includes(object.id));
    const typeLabel = object.deskPath?t('tools:deskLink'):object.type === 'label' ? t('tools:pinsTitle', { name: seriesNames.get(object.seriesId!) ?? object.seriesId }) : t(`tools:objects.${object.type}`);
    button.textContent = `${typeLabel} · ${object.text.slice(0, 22) || object.id}`;
    button.onclick = event => attempt(() => {
      const current = desk.selected();
      desk.select(event.shiftKey || event.ctrlKey ? current.includes(object.id) ? current.filter(id => id !== object.id) : [...current, object.id] : [object.id]);
      // Let the list's selection scroll settle before starting the camera flight.
      const epoch=sessionEpoch;requestAnimationFrame(()=>{if(sessionEpoch===epoch)focusHumanSelection();});
    });
    $('#object-list').append(button);
  });
  const selectionKey = JSON.stringify(ids.slice().sort());
  const panel = $('#panel-objects');
  if (selectionKey !== previousObjectListSelection) {
    previousObjectListSelection = selectionKey;
    pendingObjectListSelection = ids.length > 0;
  }
  if (!ids.length) pendingObjectListSelection = false;
  if (pendingObjectListSelection && objectListVisible()) {
    pendingObjectListSelection = false;
    if (ids.length && objectListVisible()) {
      const row = $('#object-list').querySelector<HTMLButtonElement>('.object-row.active');
      if (row) {
        const bounds = row.getBoundingClientRect();
        const visibleTop = panel.getBoundingClientRect().top + panel.clientTop;
        const visibleBottom = visibleTop + panel.clientHeight;
        if (bounds.top < visibleTop) panel.scrollTop -= visibleTop - bounds.top;
        else if (bounds.bottom > visibleBottom) panel.scrollTop += bounds.bottom - visibleBottom;
      }
    }
  }
  refreshHistory();
}
function refreshFileStatus(){
  // A static page's URL is a link base, never an overwrite destination.
  if(pagesMode)return;
  const status=$('#desk-file-status'),path=desk.filePath;
  status.hidden=!desktopMode&&!path;
  status.textContent=status.title=path??(desktopMode?t('desktop:unsavedFile'):'');
}
function refreshHistory(){
  refreshFileStatus();
  deskTabs?.refresh();
  $('#history').replaceChildren();
  const changes = desk.getChanges(Math.max(0, desk.revision - 50), 50).changes.reverse();
  for (const change of changes) {
    const row = document.createElement('div'); row.className = 'history-row';
    const kinds = change.details.map(d => !d.before ? t('messages:added') : !d.after ? t('messages:deleted') : t('messages:changed'));
    row.textContent = `r${change.revision} · ${change.actor} · ${change.operation === 'batch' ? [...new Set(kinds)].join(' / ') : change.operation} (${change.targets.length})`;
    row.title = change.targets.join(', '); $('#history').append(row);
  }
}
function objectListVisible(){return !$('#panel-objects').closest('[hidden],.desktop-dock-collapsed,[data-tab-hidden="true"]');}
const objectListVisibility = new MutationObserver(() => {
  if (objectListVisible()) render(false);
});
for (const element of [$('#sidebar'), $('#panel-objects')]) {
  objectListVisibility.observe(element, { attributes: true, attributeFilter: ['hidden'] });
}
app.addEventListener('object-filter-change', event => {
  objectFilterState=readObjectFilter(app);
  const kind = (event as CustomEvent<{ kind: 'apply' | 'category' }>).detail.kind;
  if (kind === 'category' && $('#object-filter-apply').getAttribute('aria-checked') !== 'true') return;
  pendingObjectListSelection = desk.selected().some(id => objectListIncludes(desk.get(id)));
  render(false);
});
function newPartPoint() {
  const offset = desk.summary().count % 8 * 22;
  const center = centeredPartPoint(camera,cameraSize(),{width:0,height:0},offset);
  return center;
}
function newObject(type: DeskObject['type'], extra: Partial<DeskObject> = {}) {
  const center = newPartPoint();
  const object = objectSchema.parse({ id: `${type}-${randomUuid().slice(0, 8)}`, type, ...gridPosition(center),
    ...(isShapeType(type) ? { textFit: 'shrink' } : {}),
    ...formatControls.appearance(type, desk.settingsSnapshot().defaults,extra),
    ...initialPartSize(type),
    ...(type === 'qrcode'?{text:t('creation:qrcode'),qrText:defaultQrText}:{}),
    ...(type === 'wireloom' ? {text:'Wireloom',wireloomSource:t('creation:wireloomSource')} : {}),
    ...(type === 'mermaid' ? { text: 'Mermaid', mermaidSource: t('creation:mermaidSource') } : {}),
    ...(['line', 'arrow'].includes(type) ? {...initialLinePoints(center),...selectedConnection(desk.selected().map(id => desk.get(id)),desk.snapshot(),initialLineDelta)} : {}),
    ...extra });
  Object.assign(object,newPartGridSize(object,desk.settingsSnapshot().grid));
  if(!isConnector(object))Object.assign(object,gridPosition({x:center.x-object.width/2,y:center.y-object.height/2}));
  if (['text', 'web', 'link', 'mermaid', 'wireloom', 'qrcode'].includes(type)) { editor.open(object, true); return; }
  execute([{ kind: 'add', object }], 'desk'); desk.select([object.id]);
}
const doodleButton=document.createElement('button');doodleButton.id='doodle-create';iconButton(doodleButton,'✎',t('messages:doodle'));$('#image').after(doodleButton);
doodleButton.onclick=()=>{if(busy||gesture||editor.isActive()||doodleEditor.isActive())return;attempt(()=>{const doodle=emptyDoodle();newObject('svg',{doodle,src:doodleSource(doodle,480,320),text:t('creation:doodle'),width:480,height:354});});};
app.querySelectorAll<HTMLButtonElement>('[data-add]').forEach(button => button.onclick = () => {
  const kind = button.dataset.add!;
  const type = (kind === 'arrow' ? 'line' : kind) as DeskObject['type'];
  if (!busy && !editor.isActive()) attempt(() => newObject(type, kind === 'arrow' ? { endMarker: 'arrow' } : {}));
});
createShapePicker($<HTMLButtonElement>('[data-add="rect"]'), type => {
  if (!busy && !editor.isActive()) attempt(() => newObject(type));
});
$('[data-add="roundedRect"]').remove(); $('[data-add="ellipse"]').remove();

$('#undo').onclick = () => attempt(() => { desk.undo(); });
$('#clear-ai-pointing').onclick = () => { desk.point([]); drawSelection(); };
$('#redo').onclick = () => attempt(() => { desk.redo(); });
function deleteSelection() {
  const ids = desk.selected(); if (ids.length) attempt(() => execute(ids.map(id => ({ kind: 'delete', id }))));
}
function animateDelete(mode: DeleteMode) {
  if(busy||gesture||editor.isActive()||!desk.selected().length)return;
  objectAnimator.finish();
  const ids=desk.selected();
  void bhDeletion.run(desk,ids,mode,id=>drawnNodes.get(id),canvas,()=>camera,
    ()=>execute(ids.map(id=>({kind:'delete',id}))),()=>{render();notify(t('messages:revisionObjects',{revision:desk.revision,count:desk.summary().count}));})
    .catch(error=>notify(uiErrorMessage(error),true));
}
const bhDelete = bhDeleteControls($<HTMLButtonElement>('#delete'), animateDelete);
const cutoutControls=createCutoutControls($('#image'),form,()=>desk.selected().map(id=>desk.get(id)),operations=>{
  if(busy||gesture||editor.isActive())return;
  attempt(()=>execute(operations));
},id=>drawnNodes.get(id),notify);
imageTrim=createImageTrim(desk,$('#cutout-create'),{
  ready:()=>!busy&&!gesture&&!editor.isActive()&&!identityControls.isEditing()&&!lineInput.isActive()&&!doodleEditor.isActive()&&!captureCamera.isActive()&&!imageTrim?.isActive()&&!isConfirmDialogOpen()&&!deskFiles.isBusy(),
  before:()=>{textSelection.exit();stopCamera();},
  commit:(operations,id)=>{desk.execute({actor:'human',expectedRevision:desk.revision,snap:'exact',operations});desk.select([id]);render();},report:notify,
});
const stickerContainer=document.createElement('div');stickerContainer.id='sticker-toolbar';stampContainer.after(stickerContainer);
const stickerControls=createStickerControls(form,()=>desk.selected().map(id=>desk.get(id)),operations=>{
  if(busy||gesture||editor.isActive())throw new Error(t('messages:finishStickers'));
  execute(operations);renderDecorations(operations.map(op=>'id' in op?op.id:''));notify(t('messages:stickersUpdated'));
},notify,stickerContainer);
for (const direction of ['front', 'forward', 'backward', 'back'] as const) {
  $(`#${direction}`).onclick = () => attempt(() => execute([{ kind: 'order', ids: desk.selected(), direction }]));
}
$('#card-fit-text').onclick = () => {
  if(busy||gesture||editor.isActive()||desk.selected().length!==1)return;
  const object=desk.get(desk.selected()[0]);
  if(object.type!=='text'||object.cutout||fileFor(desk.snapshot(),object.id))return;
  attempt(()=>{
    const measured=measureDeskText(desk,[object.id],id=>drawnNodes.get(id)).measurements[0];
    if(measured.status!=='measured')throw new Error(t(measured.status==='pending-fonts'?'messages:fontsLoading':'messages:cannotMeasure'));
    const grid=desk.settingsSnapshot().grid,step=grid.enabled?snapInterval(grid):1;
    const height=Math.max(step,Math.ceil(measured.requiredHeight!/step)*step);
    if(height>100000)throw new Error(t('editing:invalidValue'));
    if(height!==object.height)execute([{kind:'update',id:object.id,patch:{height}}]);
  });
};
alignmentPanel=createAlignmentPanel($('#panel-alignment'),desk,{
  visible:()=>floating?.has('alignment')?floating.visible('alignment'):!$('#panel-alignment').closest('[hidden],.desktop-dock-collapsed,[data-tab-hidden="true"]'),
  ready:()=>!busy&&!gesture&&!editor.isActive()&&!lineInput.isActive()&&!isConfirmDialogOpen()&&!doodleEditor.isActive()&&!captureCamera.isActive()&&!imageTrim?.isActive(),
  apply:(operations,revision)=>{desk.execute({actor:'human',snap:'exact',expectedRevision:revision,operations});render();},
  redraw:()=>drawSelection(),report:notify,
  measure:ids=>measureDeskText(desk,ids,id=>drawnNodes.get(id)).measurements,
});
app.addEventListener('sidebar-change',()=>{alignmentPanel?.refresh();drawSelection();if(desktopMode&&objectListVisible())render(false);});
textListPanel=createTextListPanel($('#panel-search'),desk,{
  node:id=>drawnNodes.get(id),objects:()=>renderedScene,
  ready:()=>!busy&&!gesture&&!textSelection.isInteracting()&&!editor.isActive()&&!identityControls.isEditing()&&!lineInput.isActive()&&!doodleEditor.isActive()&&!captureCamera.isActive()&&!imageTrim?.isActive()&&!isConfirmDialogOpen()&&!deskFiles.isBusy(),
  focus:id=>{desk.select([id]);render(false);return fitView([id],{});},
  cancelFocus:()=>cameraAnimator.cancel('Text list changed'),
  controls:textSelection,report:notify,
});

$('#text-measure').onclick = () => {
  try {
  const report = measureDeskText(desk, desk.selected(), id => drawnNodes.get(id));
  $('#text-measure-result').textContent = report.measurements.map(item => {
    const name = desk.get(item.id).text.split('\n')[0].slice(0, 24) || item.id;
    if (item.status !== 'measured') return t('messages:measureStatus',{name,status:item.status==='pending-fonts'?t('messages:fontsLoading'):item.status==='unsupported'?t('messages:unsupported'):t('messages:cannotMeasure')});
    const state = item.overflow!.x || item.overflow!.y
      ? `${item.overflow!.x ? t('messages:overflowX') : ''}${item.overflow!.x && item.overflow!.y ? t('messages:overflowSeparator') : ''}${item.overflow!.y ? t('messages:overflowY') : ''}` : t('messages:fits');
    return t('messages:measureResult',{name,state,needed:item.requiredHeight,current:item.frame.height,warning:item.canFitByHeight?'':t('messages:heightInsufficient')});
  }).join('\n');
  } catch (error) { notify(uiErrorMessage(error), true); }
};
$('#zoom-in').onclick = () => zoom(1.25);
$('#zoom-out').onclick = () => zoom(0.8);
$('#zoom-reset').onclick = () => {wheelZoom.stop();zoom(1 / camera.zoom);};
$('#grid-snap').onclick = () => {
  if (!busy && !editor.isActive()) attempt(() => execute([{ kind: 'grid_update', patch: { enabled: !gridEnabled } }]));
};
function updatePinVisibilityButton() {
  setPinVisibilityLabel($('#label-descriptions'),pinVisibility,!desktopMode);
}
$('#label-descriptions').onclick = () => {
  pinVisibility = pinVisibility === 'all' ? 'pins' : pinVisibility === 'pins' ? 'hidden' : 'all';
  updatePinVisibilityButton(); render();
};
updatePinVisibilityButton();
function fitView(ids: string[], animation?: AnimationOptions, mode:'all'|'width'='all') {
  const objects = (ids.length ? ids.map(id => desk.get(id)) : desk.snapshot()).filter(pinIsVisible)
    .map(object => pinDescriptionVisible(object) ? object : { ...object, description: '' });
  const next = fittedCamera(objects, canvas.clientWidth, canvas.clientHeight, true,mode,desk.snapshot());
  if (!next) return;
  if (animation) return animateCamera(next, animation);
  cameraAnimator.cancel('Instant camera change');
  wheelZoom.stop();
  wheelPan.stop();
  Object.assign(camera, next);
  cameraChanged(); drawSelection();
}
function focusObjects(ids: string[],mode:'all'|'width'='all') {
  void fitView(ids, {},mode)?.catch(error => {
    if (!(error instanceof Error && error.message.startsWith('Camera animation cancelled:')))
      notify(uiErrorMessage(error), true);
  });
}
function focusHumanSelection() { focusObjects(desk.selected()); }
$('#fit').onclick = () => focusObjects([]);
$('#fit-selection').onclick = () => {if(desk.selected().length)focusObjects(desk.selected());};
$('#fit-width').onclick = () => {if(desk.selected().length===1)focusObjects(desk.selected(),'width');};
let wayfinderRun=0;
function beginWayfinder(raw:WayfinderStartInput){
  if(busy||editor.isActive()||identityControls.isEditing()||(isConfirmDialogOpen()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive())||document.hidden)throw new Error('Human editing or hidden desk; no wayfinder movement was started');
  const input=wayfinderStartSchema.parse(raw),scene=desk.snapshot().map(connectorForView);
  const first=input.id?wayfinderRoute(scene,input.id):lineRoute(scene,input.lineId!,input.from!);
  const mode=input.mode??(input.id?desk.get(input.id).wayfinderMode:undefined)??'move';
  return launchNavigation(first,mode,input,scene);
}
function startPinTravel(id:string,direction:'previous'|'next'){
  try{
    if(busy||editor.isActive()||identityControls.isEditing()||lineInput.isActive()||(isConfirmDialogOpen()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive())||document.hidden)throw new Error(t('messages:finishTravel'));
    const pin=desk.get(id),series=pinSeriesMap.get(pin.seriesId!);if(pin.type!=='label'||!series)return;
    const target=pinNeighbours(desk.snapshot(),series,id)[direction];if(!target)return;
    launchNavigation({points:[pinRoot(pin),pinRoot(target)],lineIds:[],destinationId:target.id},'move',{pinId:id},desk.snapshot());
  }catch(error){notify(uiErrorMessage(error),true);}
}
function launchNavigation(first:WayfinderRoute,mode:'move'|'tour',input:WayfinderStartInput&{pinId?:string},scene:DeskObject[]){
  const label=input.pinId?'messages:pinThread':'messages:wayfinder';
  const revision=desk.revision,generation=desk.documentGeneration,run=++wayfinderRun;
  cancelWayfinding('superseded');cameraAnimator.cancel('Wayfinder travel');objectAnimator.finish();
  const valid=()=>desk.revision===revision&&desk.documentGeneration===generation;
  const updateMarker=(marker:{x:number;y:number}|null)=>{wayfinderMarker.replaceChildren();if(marker)wayfinderMarker.append(svg('circle',{cx:marker.x,cy:marker.y,r:5/camera.zoom,fill:'#f59e0b',stroke:'#fff','stroke-width':2/camera.zoom}));};
  const reportStop=(reason:WayfinderStopReason)=>reason==='changed'?t('messages:routeChanged'):reason==='hidden'?t('messages:hiddenStop'):reason==='superseded'?t('messages:superseded'):reason==='timeout'?t('messages:travelTimeout'):t('messages:humanStop');
  navigation={runId:run,status:'moving',mode,id:input.id,lineId:input.lineId,from:input.from,pinId:input.pinId};
  const departureId=input.id??input.pinId;
  if(departureId){desk.select(desk.selected().filter(id=>id!==departureId));render(false);}else drawSelection();
  void(async()=>{
    let route:WayfinderRoute=first;
    while(run===wayfinderRun){
      navigation={...navigation!,status:'moving',reason:undefined,point:undefined,choices:undefined};
      notify(mode==='tour'?t('messages:tourNotice',{name:t(label)}):t('messages:travelNotice',{name:t(label)}));
      await wayfinderTravel.run(route.points,camera,cameraSize,valid,
        (next,marker)=>{Object.assign(camera,next);cameraChanged();drawSelection();updateMarker(marker);},reducedMotion.matches,mode);
      if(!valid())throw new WayfinderCancelled('changed');
      if(route.branch){
        navigation={...navigation!,status:'waiting',reason:'branch',point:route.branch.point,choices:route.branch.choices};
        updateMarker(route.branch.point);notify(t('messages:branch'));
        const choice=await wayfinderMap.choose(scene,route.branch,valid);
        if(!valid())throw new WayfinderCancelled('changed');
        updateMarker(null);route=lineRoute(scene,choice.lineId,choice.from);continue;
      }
      const reason=route.loop?'loop':route.destinationId?'arrived':'line-end';
      navigation={...navigation!,status:'completed',reason,point:cameraView(camera,cameraSize()).center};
      if(route.destinationId){desk.select([route.destinationId]);render(false);}else drawSelection();
      notify(route.loop?t('messages:loop'):route.destinationId?t('messages:arrived',{name:t(label)}):t('messages:lineEnd'));return;
    }
  })().catch(error=>{
    if(run!==wayfinderRun)return;updateMarker(null);
    if(error instanceof WayfinderCancelled){navigation={...navigation!,status:'cancelled',reason:error.reason,choices:undefined,point:cameraView(camera,cameraSize()).center};drawSelection();notify(label+'：'+reportStop(error.reason));return;}
    navigation={...navigation!,status:'failed',reason:'error',choices:undefined,message:error instanceof Error?error.message:String(error)};drawSelection();notify(uiErrorMessage(error),true);
  });
  return {id:input.id,lineId:input.lineId,from:input.from,runId:run,status:'started',mode,lineIds:first.lineIds,destinationId:first.destinationId};
}
function startWayfinder(id:string){try{beginWayfinder({id});}catch(error){notify(uiErrorMessage(error),true);}}

canvas.addEventListener('change', event => {
  const input = event.target as HTMLInputElement;
  if (!input.matches('[data-markdown-task]')) return;
  const id = input.closest('[data-id]')?.getAttribute('data-id');
  if (!id || busy || editor.isActive() || lineInput.isActive() || space) { render(); return; }
  try {
    const object = desk.get(id);
    const text = toggleMarkdownTask(object.text, Number(input.dataset.markdownTask));
    if (text !== object.text) execute([{ kind: 'update', id, patch: { text } }]);
  } catch (error) { notify(uiErrorMessage(error), true); }
  render();
});
canvas.addEventListener('dblclick', event => {
  if (textSelection.blocksDoubleClick()) return;
  const target = document.elementFromPoint(event.clientX, event.clientY) ?? event.target as Element;
  if (target.closest('[data-open-url], [data-open-media], [data-open-desk], [data-markdown-link], [data-markdown-task]')) return;
  const id = target.closest('[data-id]')?.getAttribute('data-id');
  if (!id || busy || editor.isActive() || lineInput.isActive()) return;
  const object = desk.get(id);
  if(object.doodle){if(!fileFor(desk.snapshot(),object.id))doodleEditor.open(object);else notify(t('messages:unfileDoodle'),true);return;}
  if (isShapeType(object.type) || ['text', 'link', 'web', 'label', 'image', 'svg', 'mermaid', 'wireloom', 'qrcode', 'prop', 'file'].includes(object.type)) editor.open(object);
});
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  if(gesture||textSelection.blocksWheel())return;
  const pinch=event.ctrlKey&&!physicalControl;
  const delta=event.deltaY||(event.shiftKey?event.deltaX:0);
  const zooming=pinch||(textSelection.isActive()?event.ctrlKey:!event.ctrlKey);
  if(zooming){
    wheelPan.stop();
    wheelZoom.zoom(wheelZoomFactor(delta,event.deltaMode,canvas.clientHeight,event.shiftKey),screen(event),reducedMotion.matches);
  }else{
    wheelZoom.stop();
    wheelPan.scroll(wheelPixels(delta,event.deltaMode,canvas.clientHeight),reducedMotion.matches);
  }
}, { passive: false });
// Middle-button release can paste the Linux primary selection after the pan ends.
canvas.addEventListener('auxclick', event => { if (event.button === 1) event.preventDefault(); });
canvas.addEventListener('pointerdown', event => {
  if (textSelection.blocksPointer(event)) return;
  if (floating?.blocked() || busy || pendingHumanTasks || gesture || editor.isActive() || (event.button !== 0 && event.button !== 1)) return;
  if (!space && event.button === 0 && (event.target as Element).closest('[data-open-url], [data-open-media], [data-open-desk], [data-markdown-link], [data-markdown-task]')) return;
  const target = event.target as Element;
  const resize = target.closest('[data-resize]')?.getAttribute('data-resize');
  const calloutTip = target.closest('[data-callout-tip]')?.getAttribute('data-callout-tip');
  const endpoint = target.closest('[data-endpoint]')?.getAttribute('data-endpoint');
  const id = target.closest('[data-id]')?.getAttribute('data-id');
  const p = world(event);
  let mode: Gesture['mode'];
  alignmentClick = id && alignmentPanel?.isOpen() && desk.selected().includes(id)
    && event.button===0&&!space&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!resize&&!calloutTip&&!endpoint
    ? {id,pointerId:event.pointerId,x:event.clientX,y:event.clientY}:undefined;
  const extendSelection = event.shiftKey || event.ctrlKey;
  const additive = extendSelection ? desk.selected() : [];
  if (space || event.button === 1) mode = 'pan';
  else if (calloutTip) mode = 'callout';
  else if (resize) mode = 'resize';
  else if (endpoint === 'start' || endpoint === 'end') mode = endpoint;
  else if (id) {
    const ids = desk.selected();
    if (extendSelection) {
      desk.select(ids.includes(id) ? ids.filter(v => v !== id) : [...ids, id]);
      render(false); if (!desk.selected().includes(id)) return;
    } else if (!ids.includes(id)) { desk.select([id]); render(false); }
    if (desk.get(id).locked) { if(alignmentClick)canvas.setPointerCapture(event.pointerId);event.preventDefault(); canvas.focus(); return; }
    mode = 'move';
  } else { if (!extendSelection) desk.select([]); render(); mode = 'marquee'; }
  const scene = desk.snapshot();
  gesture = { mode, resizeHandle: target.closest('[data-resize-handle]')?.getAttribute('data-resize-handle') as ResizeHandle | undefined, start: p, screen: screen(event), originals: desk.selected().map(id => mode === 'callout' ? connectorForView(desk.get(id)) : desk.get(id)), scene, snapScene: scene.filter(pinIsVisible), preview: scene, revision: desk.revision, camera: { x: camera.x, y: camera.y }, additive, grid: gridEnabled, gridSettings: desk.settingsSnapshot().grid, anchorId: id ?? resize ?? calloutTip ?? undefined, detach: event.altKey };
  gesture.angleStep=lineAngleStep(event);gesture.currentPoint=p;
  busy = true; canvas.setPointerCapture(event.pointerId); event.preventDefault(); canvas.focus();
});
function previewGesture(current: Gesture, point: { x: number; y: number }) {
  const scene = gesturePreview(current, point, camera.zoom); renderedScene = scene;
  renderedById.clear(); for (const object of scene) renderedById.set(object.id, object);
  const hadRounding = renderedRounding.size > 0;
  renderedRounding = buildJunctionRounding(scene.map(connectorForView));
  updateScenePreview(objectsLayer, scene, current.preview, drawObject, hadRounding || renderedRounding.size > 0); current.preview = scene;
  refreshPinPresentation(); drawPinThreads(scene);
  drawSelection(scene.filter(o => desk.selected().includes(o.id)), scene);
  if(current.mode==='move'&&!current.detach&&current.originals.length===1) {
    const source=current.originals[0];
    const target=clipTarget(source)&&!fileFor(current.scene,source.id)&&!clipFor(current.scene,source.id)?clipDropTarget(current.scene,point,camera.zoom,[source.id]):null;
    const rulerHit=rulerTarget(source)&&!fileFor(current.scene,source.id)&&!clipFor(current.scene,source.id)&&!rulerFor(current.scene,source.id)?rulerDropTarget(current.scene,point,camera.zoom,[source.id]):null;
    if(rulerHit){const hint=svg('rect',{x:rulerHit.ruler.x,y:rulerHit.ruler.y,width:rulerHit.ruler.width,height:rulerHit.ruler.height,fill:'none',stroke:'#15803d','stroke-width':3/camera.zoom,'pointer-events':'none'});overlays.append(hint);}
    if(target){const text=svg('text',{x:target.x,y:target.y-12/camera.zoom,fill:'#15803d','font-size':14/camera.zoom,'pointer-events':'none'});text.textContent=t('messages:addClip');overlays.append(text);}
    if(source.type==='clip'&&!source.clipMembers?.length) drawSnapTargets(overlays,current.scene.filter(o=>clipTarget(o)&&!o.locked&&!clipFor(current.scene,o.id)),{x:source.x+source.width/2+point.x-current.start.x,y:source.y+source.height*.5+point.y-current.start.y},camera.zoom);
  }
  if (current.mode === 'move') for (const object of scene.filter(o => o.type === 'label' && desk.selected().includes(o.id))) {
    const origin = gridOrigin(object), size = 5 / camera.zoom;
    overlays.append(svg('line', { x1: origin.x, y1: origin.y, x2: origin.x, y2: origin.y + size * 2,
      stroke: '#2563eb', 'stroke-width': 1 / camera.zoom, opacity: 0.5, 'pointer-events': 'none' }));
    overlays.append(svg('path', { d: `M ${origin.x - size} ${origin.y - size * 1.5} L ${origin.x + size} ${origin.y - size * 1.5} L ${origin.x} ${origin.y} Z`,
      fill: '#2563eb', opacity: 0.3, 'pointer-events': 'none', 'data-grid-origin': object.id }));
  }
  if (!current.detach && current.mode === 'callout') drawSnapTargets(overlays,
    scene.filter(o=>!clipFollower(scene,o.id)).filter(pinIsVisible).filter(o => !isConnector(o) && o.id !== current.originals[0].id).map(o => pinScreenObject(o, camera.zoom)),
    { x: current.originals[0].callout!.x + point.x - current.start.x, y: current.originals[0].callout!.y + point.y - current.start.y }, camera.zoom);
  if (!current.detach && current.mode === 'move' && current.originals.length === 1 && ['label','wayfinder'].includes(current.originals[0].type)) {
    const pin = scene.find(o => o.id === current.originals[0].id)!;
    drawSnapTargets(overlays, scene.filter(o=>isPinAttachmentTarget(o,scene)).filter(pinIsVisible),
      { x: pin.x + attachmentOffset(pin).x, y: pin.y + attachmentOffset(pin).y }, camera.zoom);
  }
  if (!current.detach && (current.mode === 'start' || current.mode === 'end')) {
    const pointOnLine = endpointDragPoint(current, point,camera.zoom);
    const resolved = endpointSnap(current, current.originals[0], pointOnLine, camera.zoom);
    drawSnapTargets(overlays, resolved.objects, resolved.point, camera.zoom, resolved);
  }
}
canvas.addEventListener('pointermove', event => {
  desk.pointer = world(event);
  if(alignmentClick){
    if(Math.hypot(event.clientX-alignmentClick.x,event.clientY-alignmentClick.y)<=4)return;
    alignmentClick=undefined;
  }
  if (textSelection.isPending(event.pointerId)) return;
  if (!gesture) return;
  gesture.detach = event.altKey;
  gesture.angleStep=lineAngleStep(event);gesture.currentPoint=world(event);
  if ((gesture.mode === 'start' || gesture.mode === 'end') && Math.hypot(world(event).x - gesture.start.x, world(event).y - gesture.start.y) * camera.zoom > 2) gesture.endpointMoved = true;
  const p = world(event), delta = { x: p.x - gesture.start.x, y: p.y - gesture.start.y };
  if (gesture.mode !== 'pan' && gesture.mode !== 'marquee') { previewGesture(gesture, p); return; }
  if (gesture.mode === 'pan') {
    const s = screen(event); camera.x = gesture.camera.x + s.x - gesture.screen.x; camera.y = gesture.camera.y + s.y - gesture.screen.y; cameraPanned();
  } else {
    drawSelection();
    const color = frameColors(desk.settingsSnapshot().background).selection;
    overlays.append(svg('rect', { x: Math.min(p.x, gesture.start.x), y: Math.min(p.y, gesture.start.y), width: Math.abs(delta.x), height: Math.abs(delta.y), fill: color, 'fill-opacity': .13, stroke: color, 'stroke-width': 1 / camera.zoom }));
  }
});
function endGesture(event: PointerEvent, cancel = false) {
  const click=alignmentClick;alignmentClick=undefined;
  if(!cancel&&click?.pointerId===event.pointerId&&alignmentPanel?.isOpen()
    &&Math.hypot(event.clientX-click.x,event.clientY-click.y)<=4){
    gesture=null;busy=false;
    if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
    alignmentPanel.choose(click.id);render(false);return;
  }
  const current = gesture; if (!current) return;
  gesture = null; busy = false;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  // Camera-only movement must not rebuild Markdown and discard native text ranges.
  if (current.mode === 'pan') { drawSelection(); return; }
  if (cancel) { render(); return; }
  current.detach = event.altKey;
  current.angleStep=lineAngleStep(event);
  const p = world(event);
  if (current.mode !== 'marquee' && !gestureOperations(current, p, camera.zoom).length) {
    if (JSON.stringify(current.preview) !== JSON.stringify(current.scene)) render();
    else drawSelection();
    return;
  }
  attempt(() => {
    if (current.mode !== 'marquee') {
      const operations = gestureOperations(current, p, camera.zoom);
      if (operations.length) desk.execute({ actor: 'human', expectedRevision: current.revision, operations });
    } else if (current.mode === 'marquee') {
      const x1 = Math.min(p.x, current.start.x), x2 = Math.max(p.x, current.start.x);
      const y1 = Math.min(p.y, current.start.y), y2 = Math.max(p.y, current.start.y);
      const selected = desk.snapshot().filter(pinIsVisible).filter(object => {
        const o = object.type === 'label' ? labelVisualBounds(object, pinDescriptionVisible(object), camera.zoom) : headSelectedProp(object) ? propSelectionBounds(object) : bounds(object);
        return o.x >= x1 && o.y >= y1 && o.x + o.width <= x2 && o.y + o.height <= y2;
      }).map(o => o.id);
      desk.select([...new Set([...current.additive, ...selected])]);
    }
  });
}
canvas.addEventListener('pointerup', event => endGesture(event));
canvas.addEventListener('pointercancel', event => endGesture(event, true));
canvas.addEventListener('lostpointercapture', event => { if (gesture) endGesture(event, true); });
window.addEventListener('blur', () => { alignmentClick=undefined;space = false; if (gesture) { gesture = null; busy = false; render(); } });
function updateEndpointAngleKeys(event:KeyboardEvent){
  if(!['Control','Shift','Alt'].includes(event.key)||!gesture||!['start','end'].includes(gesture.mode))return;
  gesture.angleStep=lineAngleStep(event);gesture.detach=event.altKey;
  if(gesture.currentPoint)previewGesture(gesture,gesture.currentPoint);
}
window.addEventListener('keydown',updateEndpointAngleKeys);
window.addEventListener('keyup',updateEndpointAngleKeys);
let keyboardEdit:{edit:KeyboardGeometryEdit,revision:number}|undefined;
function finishKeyboardEdit(){
  const current=keyboardEdit;if(!current)return;
  keyboardEdit=undefined;busy=false;
  try{
    const operations=current.edit.operations();
    if(operations.length)desk.commitGeometry({actor:'human',snap:'exact',expectedRevision:current.revision,operations});
    // Preserve unrelated DOM/media instead of rebuilding the entire desk on release.
    drawMoveFrame(desk.snapshot(),true);
    // A height change can expose or hide the entire image below its title.
    if(operations.some(op=>op.kind==='update'&&op.patch.height!==undefined)){
      desk.imageGeometry.observe(renderedScene,undefined,sessions.active.bitmaps);
      imageTrim?.update();
    }
    deskOverview.setObjects(renderedScene.filter(pinIsVisible));
    $('#revision').textContent=`rev. ${desk.revision}`;
    $<HTMLButtonElement>('#undo').disabled=!desk.summary().canUndo;
    $<HTMLButtonElement>('#redo').disabled=!desk.summary().canRedo;
    const ids=desk.selected();if(ids.length)propertyEditor.sync(ids.map(id=>desk.get(id)));
    refreshHistory();
    notify(t('messages:revisionObjects',{revision:desk.revision,count:desk.summary().count}));
  }catch(error){render();notify(uiErrorMessage(error),true);}
}
window.addEventListener('keyup',event=>{if(event.key.startsWith('Arrow'))finishKeyboardEdit();});
window.addEventListener('blur',finishKeyboardEdit);
document.addEventListener('visibilitychange',()=>{if(document.hidden)finishKeyboardEdit();});
window.addEventListener('pointerdown',finishKeyboardEdit,true);
window.addEventListener('keydown', event => {
  if(keyboardEdit && (!event.key.startsWith('Arrow')||event.ctrlKey||event.metaKey))finishKeyboardEdit();
  if((nativeComposition||floating?.blocked()||desktopModal||isConfirmDialogOpen()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive()))return;
  if (editor.isActive()) return;
  if ((event.target as Element).closest('input,textarea,select') || colorControls.isOpen()) return;
  if (event.code === 'Space') { space = true; event.preventDefault(); }
  if (gesture) return;
  if (event.key.startsWith('Arrow') && !event.ctrlKey && !event.metaKey) {
    if((busy&&!keyboardEdit) || identityControls.isEditing() || (event.target as Element).closest('[contenteditable]:not([contenteditable="false"]),[role="dialog"],button'))return;
    event.preventDefault();
    try{
      keyboardEdit??={edit:new KeyboardGeometryEdit(renderedScene,desk.selected(),desk.settingsSnapshot().grid),revision:desk.revision};
      busy=true;
      keyboardEdit.edit.step(event.key,event.shiftKey,event.altKey,camera.zoom);
      drawMoveFrame(keyboardEdit.edit.scene,true);
    }catch(error){keyboardEdit=undefined;busy=false;render();notify(uiErrorMessage(error),true);}
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='g') {
    event.preventDefault();if(busy)return;
    attempt(()=>{const scene=desk.snapshot(),selected=desk.selected();const files=selected.filter(id=>desk.get(id).type==='file');
      if(selected.some(id=>fileFor(scene,id)&&desk.get(id).type!=='file'))throw new Error(t('messages:groupInFile'));
      if(files.length&&(!event.shiftKey||files.length!==selected.length))throw new Error(t('messages:mergeFiles'));
      const operations:Operation[]=files.length?files.map(id=>({kind:'delete',id})):event.shiftKey?unbundleOperations(scene,selected):bundleOperations(scene,selected);
      if(operations.length){execute(operations);if(!event.shiftKey&&operations[0].kind==='add')desk.select([operations[0].object.id]);}});return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteSelection(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); attempt(() => { if (event.shiftKey) desk.redo(); else desk.undo(); }); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); attempt(() => { desk.redo(); }); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); attempt(() => { desk.select(desk.snapshot().map(o => o.id)); }); }
  if (event.key === 'Escape') attempt(() => { desk.select([]); });
});
window.addEventListener('keyup', event => { if (event.code === 'Space') space = false; });

function addFiles(files: File[],at?:Point) {
  return insertFiles(files,at).catch(error=>notify(uiErrorMessage(error),true));
}
async function insertFiles(files: File[],at?:Point,startIndex=0) {
  const target=sessions.active,epoch=sessionEpoch,generation=desk.documentGeneration,revision=desk.revision;
  const assertTarget=()=>{if(sessions.active!==target||sessionEpoch!==epoch||desk.documentGeneration!==generation||desk.revision!==revision)throw Error(t('messages:pasteChanged'));};
  pendingHumanTasks++;
  const operations: Operation[] = [];
  busy = true;
  try {
    for (const file of files) {
      if (!imageTypes.includes(file.type)) throw new Error(t('messages:unsupportedImage'));
      if (file.size > MAX_ASSET_BYTES) throw new Error(t('messages:imageLimit'));
      const src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error(t('messages:imageReadFailed'))); reader.readAsDataURL(file);
      });
      const image = new Image(); image.src = src;
      await image.decode();assertTarget();
      const type=file.type==='image/svg+xml'?'svg':'image';
      const grid=desk.settingsSnapshot().grid;
      const size=newPartGridSize({type,...initialImageSize(image.naturalWidth,image.naturalHeight)},grid);
      const offset=(startIndex+operations.length)*(grid.enabled?Math.max(24,snapInterval(grid)):24);
      operations.push({ kind: 'add', object: objectSchema.parse({
        id: `image-${randomUuid().slice(0, 8)}`, type: file.type === 'image/svg+xml' ? 'svg' : 'image', src,
        ...size,...gridPosition(at?{x:at.x+offset,y:at.y+offset}:centeredPartPoint(camera,cameraSize(),size,offset)),text:file.name,
      }) });
    }
    assertTarget();
    if (operations.length) applyHumanAction(() => { execute(operations); desk.select(operations.map(op => op.kind === 'add' ? op.object.id : '')); });
  } finally {pendingHumanTasks--;busy=false;}
}
function clipboardTextTarget(target: EventTarget | null) {
  return editor.isActive() || identityControls.isEditing() || colorControls.isOpen()
    || target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
}
for (const kind of ['copy', 'cut'] as const) window.addEventListener(kind, event => {
  if((nativeComposition||floating?.blocked()||desktopModal||isConfirmDialogOpen()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive())){event.preventDefault();return;}
  if (clipboardTextTarget(event.target) || !getSelection()?.isCollapsed || busy || gesture || !event.clipboardData) return;
  const scene=desk.snapshot();
  const selected=new Set(desk.selected().flatMap(id=>['clip','file','ruler'].includes(desk.get(id).type)?fileGroup(scene,id).map(o=>o.id):[id]));
  const objects = scene.filter(object => selected.has(object.id));
  if (!objects.length) return;
  event.preventDefault();
  try {
    const copied = partClipboard.write(event.clipboardData, objects,desk.settingsSnapshot().series);
    if (kind === 'cut') {
      desk.execute({ actor: 'human', expectedRevision: desk.revision, operations: objects.map(object => ({ kind: 'delete', id: object.id })) });
      render();
    }
    notify(t(kind==='cut'?'messages:cut':'messages:copied',{count:copied.count,scope:copied.text?'':t('messages:localPasteOnly')}));
  } catch (error) { notify(uiErrorMessage(error), true); }
});
async function pasteClipboard(content: ClipboardContent,at?:Point) {
  if (partClipboard.matches(content.token, content.html)) {
    desk.select(partClipboard.paste(desk,undefined,at&&gridPosition(at)));
    render(); notify(t('messages:pasted',{count:desk.selected().length}));
    return;
  }
  const token=partClipboardToken(content.token,content.html);
  if(token){
    const revision=desk.revision,generation=desk.documentGeneration;
    let remote:unknown=null;
    if(desktopMode)remote=sessions.copiedParts(token);
    else try{remote=await recovery.clipboardRequest(token);}catch{/* Best effort: ordinary paste remains available. */}
    if(desk.revision!==revision||desk.documentGeneration!==generation||(isConfirmDialogOpen()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive())||editor.isActive()||identityControls.isEditing()||gesture)throw new Error(t('messages:pasteChanged'));
    const parsed=clipboardTransferSchema.safeParse(remote);
    if(parsed.success&&parsed.data.token===token){
      const frames=parsed.data.objects.map(bounds),left=Math.min(...frames.map(b=>b.x)),top=Math.min(...frames.map(b=>b.y));
      const right=Math.max(...frames.map(b=>b.x+b.width)),bottom=Math.max(...frames.map(b=>b.y+b.height));
      const origin=gridPosition(at??centeredPartPoint(camera,cameraSize(),{width:right-left,height:bottom-top}));
      // The existing paste transaction remaps every ID/reference and creates independent pin series.
      desk.select(partClipboard.pasteRemote(desk,parsed.data,token,{x:origin.x-left,y:origin.y-top}));
      render();notify(t('messages:pastedFromDesk',{count:desk.selected().length}));return;
    }
  }
  if (content.files.length) { await addFiles(content.files,at); return; }
  const file = svgClipboardFile(content.text);
  if (file) { await addFiles([file],at); return; }
  if (!content.text.trim()) { notify(t('messages:nothingToPaste'), true); return; }
  if (content.text.length > 100_000) throw new Error(t('messages:pasteTextLimit'));
  const url = singleClipboardUrl(content.text);
  const id = `${url ? 'link' : 'text'}-${randomUuid()}`;
  const type=url?'link':'text';
  const appearance=formatControls.appearance(type,desk.settingsSnapshot().defaults);
  const size=initialPartSize(type) as {width:number;height:number};
  execute([{ kind: 'add', object: { ...appearance,
    id, type, ...size,...gridPosition(at??centeredPartPoint(camera,cameraSize(),size)),
    text: url ?? content.text, ...(url ? { url } : {}) } }]);
  desk.select([id]); render(); notify(url ? t('messages:linkPasted') : t('messages:cardPasted'));
}
$('#clipboard').onclick = () => pasteFromToolbar();
async function pasteFromToolbar(at?:Point) {
  if (busy || gesture || editor.isActive() || identityControls.isEditing()) return;
  const revision=desk.revision,generation=desk.documentGeneration,target=sessions.active,epoch=sessionEpoch;
  const selected=at&&JSON.stringify(desk.selected());
  pendingHumanTasks++;busy=true;
  try {
    const content = await (desktopMode?desktopToolbarClipboard():readClipboardContent());
    if(sessions.active!==target||sessionEpoch!==epoch||desk.documentGeneration!==generation||desk.revision!==revision) throw new Error(t('messages:pasteReadChanged'));
    if(at&&selected!==JSON.stringify(desk.selected()))throw new Error(t('messages:pasteReadChanged'));
    await pasteClipboard(content,at);
  } catch (error) {
    notify(error instanceof DOMException && error.name === 'NotAllowedError'
      ? t('messages:clipboardPermission')
      : uiErrorMessage(error), true);
  } finally {pendingHumanTasks--;busy=false;}
};
$('#image').onclick = () => {if(!canSwitchDesk())return;pendingImagePicker=true;$<HTMLInputElement>('#file').click();};
$<HTMLInputElement>('#file').addEventListener('cancel',()=>{pendingImagePicker=false;});
$<HTMLInputElement>('#file').onchange = event => {pendingImagePicker=false;const input = event.target as HTMLInputElement;void addFiles([...input.files ?? []]);input.value='';};
// The desktop WebView routes native file drops to HTML. Only the workspace
// imports images. Dropping a file elsewhere must not navigate away from the desk.
if (desktopMode) for (const type of ['dragover','drop'] as const) {
  document.addEventListener(type, event => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
}
$('#workspace').addEventListener('dragover', event => { event.preventDefault(); });
$('#workspace').addEventListener('drop', event => { event.preventDefault(); if (!busy) void addFiles([...event.dataTransfer?.files ?? []]); });
// Some Linux browsers emit paste before auxclick, after pointerup has ended the pan.
// Keep its origin until the next independent mouse or keyboard action.
let middleCanvasPaste = false;
window.addEventListener('pointerdown', event => {
  middleCanvasPaste = event.button === 1 && event.target instanceof Node && canvas.contains(event.target)
    && !clipboardTextTarget(event.target);
}, true);
window.addEventListener('keydown', () => { middleCanvasPaste = false; }, true);
window.addEventListener('paste', event => {
  if((nativeComposition||floating?.blocked()||desktopModal||isConfirmDialogOpen()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive())){event.preventDefault();return;}
  if (middleCanvasPaste) { event.preventDefault(); return; }
  if (clipboardTextTarget(event.target) || busy || gesture || !event.clipboardData) return;
  const content = clipboardEventContent(event.clipboardData);
  if (!desktopMode&&!content.text&&!content.files.length&&!partClipboardToken(content.token,content.html))return;
  event.preventDefault();
  pendingHumanTasks++;busy=true;
  const generation=desk.documentGeneration,revision=desk.revision,target=sessions.active,epoch=sessionEpoch;
  const pasted=desktopMode?desktopPasteContent(content).then(value=>{
    if(sessions.active!==target||sessionEpoch!==epoch||desk.documentGeneration!==generation||desk.revision!==revision)throw Error(t('messages:pasteChanged'));
    return pasteClipboard(value);
  }):pasteClipboard(content);
  void pasted.catch(error => notify(uiErrorMessage(error), true))
    .finally(() => {pendingHumanTasks--;busy=false;});
});

const recovery = new BrowserConnection({
  identity: id => { desk.deskId=id; render(); },
  beforeRelease: () => thinkingMode.assertAllowed('release'),
  fileBusy: () => deskFiles.isBusy(),
  handoff: url => { void connectionPanel.display(url); },
  handoffError: message => notify(uiErrorMessage(message), true),
  disconnected: () => { cancelWayfinding('changed');cancelConfirmDialog(); bhDeletion.stop(); activityLed.clear(); objectAnimator.finish(); cameraAnimator.cancel('Desk disconnected'); desk.point([]); drawSelection(); },
  status: (state, detail, detailKey) => {
    bellControls.connected(state==='connected');
    if (state === 'connected') connectionPanel.hide();
    const status = $('#connection');
    uiText(status, state === 'connected' ? 'shell:connected' : state === 'released' ? 'shell:released' : state === 'blocked' ? 'shell:blocked' : 'shell:reconnecting');
    status.classList.toggle('connected', state === 'connected');
    status.classList.toggle('error', state === 'blocked');
    const detailNode=$('#connection-detail');
    if(detailKey)uiText(detailNode,detailKey);else{detailNode.removeAttribute('data-i18n');detailNode.textContent=detail;}
    if (state === 'blocked') notify(detail, true);
    else if ($('#message').dataset.connection === 'true') notify('');
    $('#message').dataset.connection = state === 'blocked' ? 'true' : 'false';
  },
});
const deskToast=createDeskToast();
const connectionPanel = connectionControls(app, () => recovery.requestHandoff(), message => notify(message, true));
// This adapter owns the editor controls, shared across tabs in the desktop app.
const requestEditor: RequestEditor = {
  active: () => sessions.active,
  prepare(method) {
    if (typeof method === 'string') activityLed.pulse(method);
    thinkingMode.assertAllowed(method);
    if(deskMenu.isEditing()&&['load_document','text_select','text_list_set'].includes(method))throw new Error('Human editing in progress. Retry after it completes.');
    if(deskFiles.isBusy()&& !['summary','get','list','state','context','settings','selection','changes','file_saved','camera_get','ui_get'].includes(method))throw new Error('Human file operation in progress. No change was made.');
    if((nativeComposition||floating?.blocked()||desktopModal||isConfirmDialogOpen()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive())&&['pin_fit','execute','lock','undo','redo','select','point','load_document','fit','camera_move','wayfinder_start','ui_set','text_select','text_list_set'].includes(method))throw new Error('Human confirmation in progress. No change was made; wait for the user.');
    if (['fit', 'camera_move','wayfinder_start'].includes(method)) humanScroll.assertIdle();
    if ((busy && method!=='camera_get') || (lineInput.isActive() && !['camera_get','summary','context','list','get','state','selection','settings','changes','file_saved','asset_read','ui_get','text_measure','text_selection_read','text_list_read', 'text_list_get','raster','pdf_export'].includes(method)) || ((editor.isActive() || identityControls.isEditing()) && ['pin_fit', 'execute', 'lock', 'undo', 'redo', 'select', 'load_document', 'text_select', 'text_list_set'].includes(method))) throw new Error('Human editing in progress. Retry after it completes.');
    if (['fit', 'camera_move','wayfinder_start'].includes(method) && (gesture || editor.isActive() || identityControls.isEditing() || lineInput.isActive())) throw new Error('Human editing in progress. No camera change was made.');
    if (['pin_fit', 'execute', 'lock', 'undo', 'redo', 'select', 'point', 'load_document', 'fit', 'camera_move', 'wayfinder_start', 'ui_set'].includes(method)) objectAnimator.finish();
    if (method === 'load_document') {cancelWayfinding('changed');cameraAnimator.cancel('Desk contents replaced');}
  },
  bridges: [cameraControls, ids => measureDeskText(desk, ids, id => drawnNodes.get(id)), { get: () => ({ theme: getUiTheme() }), set: setUiTheme }, renderMermaid, scale => rasterPointedCard(desk, id => drawnNodes.get(id), scale),text=>renderQrCode(text,getUiLanguage()),{
    wireloom: renderWireloom,
    textSelection: aiTextSelection,
    textList: textListPanel,
    pdf:async()=>{
      const r=await deskPdf(desk,canvas,id=>pinDescriptionVisible(desk.get(id)));
      if(r.bytes.length>MAX_PDF_EXPORT_BYTES)throw new Error('PDF exceeds 250MB');
      const base64=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('PDF encoding failed'));
        reader.readAsDataURL(new Blob([r.bytes.slice().buffer],{type:'application/pdf'}));
      });
      return{sessionId:desk.sessionId,revision:r.revision,bounds:r.bounds,raster:r.raster,webCount:r.webCount,base64};
    },
    capture:async input=>{
      const bounds=captureBounds(desk,input);
      const r=await deskSceneRaster(desk,canvas,id=>pinDescriptionVisible(desk.get(id)),bounds,input.scale);
      const dataUrl=r.bitmap.toDataURL('image/png');checkAssetBytes(dataBytes(dataUrl).length);
      return{sessionId:desk.sessionId,revision:r.revision,bounds:r.bounds,width:r.raster.width,height:r.raster.height,scale:r.raster.scale,webCount:r.webCount,dataUrl};
    },
    pinFit:input=>{
      const operations=browserPinFitOperations(desk,input.seriesIds);
      const result=desk.execute({actor:input.actor,expectedRevision:input.expectedRevision,snap:'exact',operations});
      return{...result,frames:operations.map(op=>op.kind==='series_update'?{seriesId:op.id,...op.patch}:null)};
    },
  }],
  changed: () => cancelWayfinding('changed'),
  saveFonts: () => saveFontDefaults(desk.settingsSnapshot().fonts!),
  fit: (ids, durationMs) => fitView(ids, {durationMs}),
  canAnimate: () => !document.hidden && !reducedMotion.matches,
  async animate(flight) {
    cameraAnimator.cancel('Object movement started');
    canvas.dataset.objectMoving = 'true';
    try {
      return await objectAnimator.run(flight, drawMoveFrame, () => { delete canvas.dataset.objectMoving; render(); });
    } finally { delete canvas.dataset.objectMoving; }
  },
  refresh(request, animatedMove) {
    // Read-only requests must not rebuild iframes or steal form edits.
    if (request.method === 'point') drawSelection();
    if (!animatedMove && ['pin_fit', 'execute', 'lock', 'undo', 'redo', 'select', 'load_document'].includes(request.method)) render();
    if (request.method === 'load_document') { bhDeletion.stop();partClipboard.clear(); if(desk.filePath)deskFiles.record(desk.filePath);fitView(desk.selected()); }
    if(request.method==='file_saved'&&desk.filePath&&(!request.expectedGeneration||request.expectedGeneration===desk.documentGeneration)){deskFiles.record(desk.filePath);refreshFileStatus();}
  },
  report: error => notify(uiErrorMessage(error), true),
};

// Keep tab switching blocked while decoding archives or awaiting presentation.
async function handleDeskRequest(target: DeskSession, request: Request | {method:'clipboard_read'; token:string}): Promise<unknown> {
  let result:unknown;
  pendingRequests++;
  try {
    if (target !== sessions.active) {
      if (request.method === 'clipboard_read') throw Error('Target desk is not active');
      return await executeDeskRequest(target, request, requestEditor);
    }
    if (request.method === 'clipboard_read') return target.clipboard.export(request.token);
    if (request.method === 'file_snapshot') {
      thinkingMode.assertAllowed('file_snapshot');
      const {desk} = target;
      const revision=desk.revision,generation=desk.documentGeneration,sessionId=desk.sessionId,count=desk.summary().count;
      const bytes=await encodeDeskFile(desk);
      return {revision,generation,sessionId,count,archiveDataUrl:bytesDataUrl(bytes)};
    }
    if (request.method === 'load_document') {
      const archive = (request.document as {archiveDataUrl?:string} | null)?.archiveDataUrl;
      if (archive) {
        const {objects,settings,warnings} = await decodeDeskFile(dataBytes(archive));
        const result = await executeDeskRequest(target, {...request, document:{objects,settings}}, requestEditor);
        return {...result as object, missingAssets:warnings};
      }
    }
    result=await executeDeskRequest(target, request, requestEditor);
  } finally { pendingRequests--; }
  // Revealing a hidden dock (or restoring its floating window) needs an idle editor.
  if(request.method==='text_list_set'){
    try{
      if(request.action==='set')sidebarControls.show('search');
      floating?.refresh();
    }catch(error){requestEditor.report(error);}
  }
  return result;
}
async function connect(token: string, port: string, manual = false, host = '127.0.0.1', current=()=>true) {
  if (manual && (recovery.hasPairing() || desk.summary().count > 0) && !await confirmAction(t('messages:switchConnectionTitle'),t('messages:switchConnectionMessage'),t('messages:switchConnection'))) return;
  if(!current())return;
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535 || token.length < 22) { notify(t('messages:invalidConnection'), true); return; }

  // Do not serialize flights in the protocol chain: reads/release must remain responsive.
  recovery.connect(token, port, async (ws, event) => {
    let id: string | undefined;
    try {
      const message = JSON.parse(String(event.data));
      if(message.type==='desk_toast'){deskToast.show(message);return;}
      if(message.type==='bell_state'){bellControls.update(message);return;}
      if(message.type==='bell_collected'){bellControls.collected(message);return;}
      if(message.type==='ai_activity'){activityLed.pulse('tool');return;}
      id = message.id;
      if (typeof id !== 'string') throw new Error('Invalid request ID');
      const result=await handleDeskRequest(sessions.active, message.request);
      ws.send(JSON.stringify({id,result}));
    } catch (error) { ws.send(JSON.stringify({ id, error: error instanceof Error ? error.message : String(error) })); }
  }, manual, host);
}
let connectionAttempt = 0;
async function connectUrl(value: string, manual: boolean) {
  if(pagesMode)throw new Error(t('messages:pagesNoConnection'));
  const attempt = ++connectionAttempt;
  let allowedHosts = ['127.0.0.1', 'localhost'];
  try {
    const response = await fetch('/connection-policy', { cache: 'no-store' });
    if (response.ok) {
      const policy = await response.json();
      if (Array.isArray(policy.allowedHosts) && policy.allowedHosts.every((host: unknown) => typeof host === 'string')) allowedHosts = policy.allowedHosts;
    }
  } catch { /* Fail closed for LAN; local URLs remain usable during downtime. */ }
  if (attempt !== connectionAttempt) return;
  let parsed:ReturnType<typeof parseConnectionUrl>;
  try{parsed=parseConnectionUrl(value,allowedHosts);}catch(error){if(error instanceof ConnectionUrlError)throw new Error(t(`connection:${error.code}`));throw error;}
  if (!parsed.token) throw new Error(t('messages:missingToken'));
  await connect(parsed.token, parsed.port, manual, parsed.host,()=>attempt===connectionAttempt);
}
$<HTMLFormElement>('#connect-form').onsubmit = event => {
  event.preventDefault();
  try {
    const url = $<HTMLInputElement>('#connection-url');
    void connectUrl(url.value, true).catch(error => notify(uiErrorMessage(error), true));
  } catch (error) { notify(uiErrorMessage(error), true); }
};
const startupParameters=new URLSearchParams(location.search);
const launchName=startupParameters.get('newDeskName');
const suggestedDeskName=launchName===null?null:localizedLaunchName(launchName,startupParameters.get('newDeskNameAuto')==='1',t('creation:untitled'));
if(suggestedDeskName&&!desk.list().length&&!desk.settingsSnapshot().name){
 try{desk.execute({operations:[{kind:'desk_rename',name:suggestedDeskName}]});notify(t('messages:deskNamed',{name:suggestedDeskName}));}catch{/* Invalid launch hints never prevent opening a desk. */}
}
if(launchName!==null||startupParameters.has('newDeskNameAuto')){
 startupParameters.delete('newDeskName');startupParameters.delete('newDeskNameAuto');history.replaceState(null,'',location.pathname+(startupParameters.size?'?'+startupParameters.toString():'')+location.hash);
}
const standaloneStartup=desktopMode||pagesMode||startupParameters.get('connect')==='off';
if(standaloneStartup){
  if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  uiText($('#connection'),'messages:standalone');
  uiText($('#connection-detail'),'messages:standaloneHelp');
}
if (location.hash&&!standaloneStartup) {
  const initialUrl = location.href;
  history.replaceState(null, '', location.pathname + location.search);
  $<HTMLInputElement>('#connection-url').value = initialUrl;
  void connectUrl(initialUrl, false).catch(error => notify(uiErrorMessage(error), true));
}
const lineInput=createLineInput(canvas,viewport,$<HTMLButtonElement>('[data-add="line"]'),desk,world,()=>camera.zoom,
 ()=>formatControls.appearance('line',desk.settingsSnapshot().defaults),()=>render(),()=>!busy&&!gesture&&!editor.isActive()&&!identityControls.isEditing()&&!(isConfirmDialogOpen()||doodleEditor.isActive()||captureCamera.isActive()||imageTrim?.isActive()),notify,()=>renderedScene.filter(pinIsVisible).map(o=>isConnector(o)?connectorForView(o):pinScreenObject(o,camera.zoom)));
function overviewContext(){return `${desk.sessionId}:${sessionEpoch}:${desk.documentGeneration}:${camera.zoom}`;}
function panFromOverview(center:{x:number;y:number},context:string){
  if(context!==overviewContext()||!canSwitchDesk())throw Error(t('files:desktopSwitchBusy'));
  if(!Number.isFinite(center.x)||!Number.isFinite(center.y))throw Error('Invalid map position');
  const next=movedCamera(camera,cameraSize(),{center}).camera;
  cancelWayfinding('human');cameraAnimator.cancel('Map drag');objectAnimator.finish();wheelZoom.stop();wheelPan.stop();
  Object.assign(camera,next);cameraPanned();
}
const deskOverview=createDeskOverview($('#workspace'),canvas,$('#message'),camera,{context:overviewContext,canStart:()=>canSwitchDesk(),move:(center,context)=>{try{panFromOverview(center,context);}catch(error){notify(uiErrorMessage(error),true);}}});
if(!pagesMode)$('#message').after($('#desk-file-status'));
if(!desktopMode)createTopbarCollapse(app,()=>!busy&&!gesture&&!editor.isActive()&&!identityControls.isEditing()&&!doodleEditor.isActive()&&!captureCamera.isActive()&&!imageTrim?.isActive()&&!lineInput.isActive()&&!isConfirmDialogOpen(),()=>{stopCamera();drawSelection();editor.reposition();});
render();

if(pagesMode){
 uiText($('#empty small'),'messages:pagesEmptyHint');
 const reference=startupParameters.get('desk');
 if(reference)void deskFiles.openInitial(reference).then(async loaded=>{
  if(!loaded)return;
  if(startupParameters.get('pdf'))return deskFiles.openPdfHere();
  const id=initialFocusTarget(startupParameters,desk.settingsSnapshot().initialFocusId);
  if(!id)return;
  await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
  if(!desk.snapshot().some(object=>object.id===id)){
    desk.select([]);fitView([]);notify(t('messages:focusMissing',{id}),true);return;
  }
  desk.select([id]);fitView([id]);
 });
}

/** Rebind shared controls synchronously; never run a callback against a half-switched session. */
function canSwitchDesk(ignoreFloating=false):boolean{
  return !nativeComposition&&(ignoreFloating||!floating?.blocked())&&!desktopModal&&!busy&&!gesture&&!pendingRequests&&!pendingHumanTasks&&!pendingImagePicker&&!keyboardEdit&&!textSelection.isInteracting()
    &&!editor.isActive()&&!identityControls.isEditing()&&!propertyEditor.isEditing()&&!lineInput.isActive()
    &&!doodleEditor.isActive()&&!captureCamera.isActive()&&!imageTrim?.isActive()&&!deskFiles.isBusy()&&!deskMenu.isEditing()
    &&!colorControls.isOpen()&&!propControls.isBusy()&&!textListPanel?.isBusy()&&!isConfirmDialogOpen();
}
function bindSession(id:string){
  const next=sessions.get(id);if(next===sessions.active)return true;
  if(!canSwitchDesk()){notify(t('files:desktopSwitchBusy'),true);return false;}
  const old=sessions.active;old.pinVisibility=pinVisibility;old.textSelection=textSelection.snapshot();
  old.textSelectionListId=textListPanel?.selectionListId();
  stopCamera();bhDeletion.stop();wayfinderRun++;stampPressSerial++;clearTimeout(stampPressTimer);stampPressIds.clear();
  textSelection.exit();navigation=undefined;alignmentClick=undefined;
  for(const popup of document.querySelectorAll<HTMLElement>(':popover-open'))popup.hidePopover();
  sessionEpoch++;sessions.activate(id);desk=next.desk;camera=next.camera;partClipboard=next.clipboard;pinVisibility=next.pinVisibility;
  propertyEditor.bindDesk(desk);identityControls.bindDesk(desk);deskFiles.bindDesk(desk);deskMenu.bindDesk(desk);
  authoring.bindDesk(desk);formatControls.bindDesk(desk);toneControls.bindDesk(desk);alignmentPanel?.bindDesk(desk);
  aiTextSelection.bindDesk(desk);textListPanel?.bindDesk(desk);imageTrim?.bindDesk(desk);lineInput.bindDesk(desk);
  captureCamera.bindDesk(desk,camera);deskOverview.bindCamera(camera);thinkingMode.bindSession(next);
  previousObjectListSelection='';pendingObjectListSelection=false;updatePinVisibilityButton();render();
  notify(t('messages:revisionObjects',{revision:desk.revision,count:desk.summary().count}));
  const selection=next.textSelection,host=selection?drawnNodes.get(selection.id)?.querySelector<HTMLElement>('.markdown-text'):undefined;
  if(selection&&host&&desk.selected().length===1&&desk.selected()[0]===selection.id){
    const range=textSelection.restore(selection,host);
    if(range&&next.textSelectionListId)textListPanel?.restoreSelectionOwner(next.textSelectionListId,selection.id,range);
  }
  return true;
}
function showDesktopTab(next:Desk){
  const id=next.sessionId;
  sessions.add(next);
  if(!bindSession(id)){sessions.remove(id);throw Error(t('files:desktopSwitchBusy'));}
  if(next.filePath)deskFiles.record(next.filePath);
  if(next.filePath||next.hasUnsavedChanges())fitView([]);
}
function openDesktopDocument(document:unknown,path:string,diskVersion:string){
  if(!canSwitchDesk())throw Error(t('files:desktopSwitchBusy'));
  const target=agents?.canReuseTab()?desk:new Desk(newDeskSettings());
  target.replaceDocument(document);
  rememberDesktopFile(target,path,diskVersion);
  if(target!==desk)return showDesktopTab(target);
  deskFiles.record(path);
  refreshLoadedDesk();
}
function addDesk(){
  if(!canSwitchDesk()){notify(t('files:desktopSwitchBusy'),true);return;}
  const next=sessions.add(new Desk(newDeskSettings()));bindSession(next.desk.sessionId);
}
async function closeDesk(id:string){
  if(!canSwitchDesk()){notify(t('files:desktopSwitchBusy'),true);return;}
  const target=sessions.get(id),revision=target.desk.revision,generation=target.desk.documentGeneration;
  if(target.desk.hasUnsavedChanges()){
    const choice=await choiceDialog({title:t('files:unsavedTitle'),message:t('files:closeDeskMessage',{name:target.desk.settingsSnapshot().name||t('controls:untitled')}),cancel:'cancel',choices:[
      {value:'save',label:t('files:saveCloseDesk')},{value:'discard',label:t('files:discardDesk'),danger:true},{value:'cancel',label:t('files:cancel')}
    ]});
    if(choice==='cancel'||!canSwitchDesk()||target.desk.revision!==revision||target.desk.documentGeneration!==generation)return;
    if(choice==='save'&&(await deskFiles.saveForClose(target.desk)===null||target.desk.hasUnsavedChanges()||target.desk.revision!==revision||target.desk.documentGeneration!==generation||!canSwitchDesk()))return;
  }
  if(target===sessions.active){
    const other=sessions.all().find(session=>session!==target)??sessions.add(new Desk(newDeskSettings()));
    if(!bindSession(other.desk.sessionId))return;
  }
  sessions.remove(id);deskTabs?.refresh();
}
function desktopError(error:unknown){notify(uiErrorMessage(error),true);}
type DialogKind='desk'|'app'|'about'|'ai'|'approval'|'conflict';
let pendingDialog:{kind:DialogKind;code?:string;id:string}|undefined;
async function showDialog(kind:DialogKind,agent?:Agent,conflict?:Conflict){
 if(!desktopModalReady||!canSwitchDesk())return false;
 const title={conflict:tr('AI接続の待受ポート','AI listener port'),desk:tr('机の設定','Desk settings'),app:tr('アプリの設定','App settings'),about:t('menu:aboutTitle'),ai:t('desktop:aiManagement'),approval:tr('AIからの接続要求','AI connection request')}[kind];
 desktopModal=true;pendingDialog={kind,code:agent?.code,id:desk.documentGeneration};
 try{
   await openDesktopDialog(title,{kind,...agent,conflict,settings:kind==='desk'?desk.settingsSnapshot():undefined,agents:kind==='ai'?agents?.list():undefined});
   return true;
 }catch(error){desktopModal=false;pendingDialog=undefined;desktopError(error);return false;}
}
async function dialogClosed(value:unknown){
 const request=pendingDialog;pendingDialog=undefined;desktopModal=false;
 if(!request)return;
 const data=value as {settings?:unknown;allow?:boolean;disconnect?:string}|null;
 if(request.kind==='approval')await native().core.invoke('agent_reply',{code:request.code,decision:data?.allow?'allow':'reject'});
 if(request.kind==='ai'&&data?.disconnect)await native().core.invoke('agent_disconnect',{code:data.disconnect});
 if(request.kind==='app'){
   await reloadPreferences();
   agents?.refresh();
 }
 if(request.kind==='desk'&&data?.settings&&request.id===desk.documentGeneration){
   const changes=appearanceOperations(desk.settingsSnapshot(),settingsSchema.parse(data.settings));
   if(changes.length)execute(changes);
 }
 render(false);floating?.refresh();
}
async function placeDeskLink(path?:string){
 const target=desk.documentGeneration;
 const result=path??(await pickDesktopFile('open',desk.filePath??'',t('files:linkLocation'),true))?.path;
 if(result&&target===desk.documentGeneration&&canSwitchDesk(true))deskFiles.addReference(result,result.split(/[\\/]/).pop()!);
}
async function installNativeMenus(ai:HTMLButtonElement){
 const file=$<HTMLButtonElement>('#file-menu'),menu=$<HTMLButtonElement>('#desk-menu');
 const action=(id:string,text:string)=>({text,action:()=>document.getElementById(id)!.click()});
 bindPopup(file,()=>{
  const recent=recentItems(deskFiles.history,false,path=>{
    const existing=sessions.all().find(s=>s.desk.filePath===path);
    if(existing){if(bindSession(existing.desk.sessionId))deskFiles.history.record(path,existing.desk.summary().name);return;}
    return deskFiles.open(path);
  });
  return [{text:t('files:newDesk'),action:addDesk},action('load-desk',t('files:loadNormal')+'…'),
   {text:t('files:recent'),enabled:!!recent.length,items:recent.length?[...recent,null,{text:tr('履歴を消去','Clear history'),action:()=>deskFiles.history.clear()}]:[]},null,
   action('save-desk',t('files:saveNormal')),action('save-desk-as',t('files:saveAs')+'…'),null,
   action('open-desk-pdf',t('files:openPdf')),action('open-desk-png',t('files:openPng'))];
 },desktopError);
 bindPopup(menu,()=>{
  const panels:Item[]=desktopDocks!.visibility().map(({id,hidden})=>({text:t(`desktop:${id}`),checked:!hidden,action:async()=>{
   if(!canSwitchDesk())return;
   if(hidden)return desktopDocks!.show(id);
   const detached=floating!.has(id);
   if(detached)await floating!.dock(id,desktopDocks!.edge(id));
   desktopDocks!.hide(id,detached);
  }}));
  panels.push({text:t('desktop:overview'),checked:!desktopOverview!.hidden(),action:()=>desktopOverview!.hidden()?desktopOverview!.show():desktopOverview!.hide()});
  return [{text:tr('パネル','Panels'),items:panels},null,
   {text:tr('机の設定…','Desk settings…'),action:()=>showDialog('desk')},
   {text:tr('アプリの設定…','App settings…'),action:()=>showDialog('app')},
   {text:t('desktop:aiManagement')+'…',action:()=>showDialog('ai')},null,
   {text:t('menu:aboutTitle')+'…',action:()=>showDialog('about')}];
 },desktopError);
 linkOptions($('[data-add=link]'),placeDeskLink,desktopError);
 agents=desktopAgents(sessions,ai,()=>void showDialog('ai'),canSwitchDesk,{
   execute:handleDeskRequest,
   refreshPanels:()=>floating?.refresh(),
   allowed:method=>thinkingMode.assertAllowed(method),
   create:()=>new Desk(newDeskSettings()),
   show:showDesktopTab,
   saved(path,name){
     deskTabs?.refresh();refreshFileStatus();
     deskFiles.history.record(path,name);
   },
 },desktopError);
 agents.refresh();bindPopup(ai,agents.items,desktopError);
 await agents.start(agent=>showDialog('approval',agent),code=>{
  if(pendingDialog?.code===code)void native().core.invoke('agent_expired',{code}).catch(desktopError);
 });
 await startDesktopNetwork(info=>showDialog('conflict',undefined,info),text=>notify(text),desktopError,desktopConfig?.startListener);
}

if(desktopMode)deskTabs=createDeskTabs(app,{sessions:()=>sessions.all(),active:()=>sessions.active,activate:bindSession,create:addDesk,close:id=>{void closeDesk(id);}});

if(desktopMode){
  const guardMain=(event:Event)=>{if(!floating?.blocked()||!event.isTrusted&&floatingActionDepth||!(event.target instanceof Element)||!app.contains(event.target)||event.target.closest('dialog'))return;event.preventDefault();event.stopImmediatePropagation();notify(t('files:desktopSwitchBusy'),true);};
  for(const type of ['click','pointerdown','beforeinput'])document.addEventListener(type,guardMain,true);
  document.addEventListener('compositionstart',()=>{nativeComposition++;},true);
  document.addEventListener('compositionend',()=>{nativeComposition=Math.max(0,nativeComposition-1);floating?.refresh();},true);
  window.addEventListener('blur',()=>{const active=document.activeElement;if(!nativeComposition&&(active instanceof HTMLInputElement||active instanceof HTMLTextAreaElement)&&active.closest('#properties,#series-panel,#authoring-tools'))active.blur();});
  await onDesktopModalClosed(value=>{void dialogClosed(value).catch(desktopError);});desktopModalReady=true;
  floating=createDesktopFloating({
    stamp:()=>({session:desk.sessionId,epoch:sessionEpoch,generation:desk.documentGeneration,revision:desk.revision,selection:JSON.stringify(desk.selected().slice().sort())}),
    ready:()=>canSwitchDesk(true),
    packet:()=>{
      const selectedIds=new Set(desk.selected());
      const scene=desk.snapshot().map(object=>{const {src,doodle,cutout,...value}=object;return {...value,...(!selectedIds.has(object.id)?{text:textPrefix(object.text,300),mermaidSource:undefined,wireloomSource:undefined,qrText:undefined}:{}),...(cutout?{cutout:{enabled:cutout.enabled}}:{})} as DeskObject;});
      return {language:document.documentElement.lang==='ja'?'ja':'en',theme:document.documentElement.dataset.theme??'light',scene,selected:desk.selected(),settings:desk.settingsSnapshot(),series:desk.listSettings(),inspectorTab:($('#sidebar .sidebar-tabs [aria-selected=true]')?.id.slice(4)??'properties') as 'properties'|'objects'|'history',formatMemory:formatControls.memory(),stampMemory:stampControls.memory(),stickerMemory:stickerControls.memory(),chosenSeries:authoring.chosen(),seriesOpen:authoring.isOpen(),filter:objectFilterState,inspectorPresentation:{fitVisible:!$('#card-fit-text').hidden,fitDisabled:$<HTMLButtonElement>('#card-fit-text').disabled,propertiesEmpty:!$('#properties-empty').hidden,url:$('#open-url').hidden?null:$<HTMLAnchorElement>('#open-url').href},point:newPartPoint(),history:[...$('#history').children].map(node=>({text:node.textContent??'',title:(node as HTMLElement).title})),search:textListPanel?.uiSnapshot(),reference:alignmentPanel?.referenceId(),ready:canSwitchDesk(true),grid:gridEnabled,pinVisibility,pointed:desk.pointed().length>0};
    },
    visibilityChanged:()=>{alignmentPanel?.refresh();drawSelection();},
    apply:async(action,panel)=>{floatingActionDepth++;try{return await applyFloatingAction(action,panel);}finally{floatingActionDepth--;}},
    floated:panel=>desktopDocks!.floating(panel),
    hidden:panel=>desktopDocks!.hide(panel,true),
    docked:(panel,edge)=>{if(panel==='inspector')sidebarControls.show(($('#sidebar .sidebar-tabs [aria-selected=true]')?.id.slice(4)??'properties'));desktopDocks!.dock(panel,edge);},edge:panel=>desktopDocks!.edge(panel),
    report:error=>notify(uiErrorMessage(error),true),
  });
  app.addEventListener('desktop-show-panel',event=>{const id=(event as CustomEvent<DesktopPanel>).detail;if(floating?.has(id)){event.stopImmediatePropagation();const sub=$('#sidebar .sidebar-tabs [aria-selected=true]')?.id.slice(4)??'properties';void floating.show(id,sub).catch(error=>notify(uiErrorMessage(error),true));}});
  desktopDocks=createDesktopDocks(app,{canMove:()=>canSwitchDesk(),float:panel=>floating!.open(panel),recover:async(panel,edge)=>{if(floating!.working())throw Error(t('files:desktopSwitchBusy'));if(floating!.editing(panel)&&!await confirmAction(t('desktop:discardInputTitle'),t('desktop:discardInputMessage'),t('desktop:discardInput')))return;await floating!.dock(panel,edge);},report:error=>notify(uiErrorMessage(error),true)});
  desktopOverview=createDesktopOverview(deskOverview,{context:overviewContext,pan:panFromOverview,canMove:()=>canSwitchDesk(),report:error=>notify(uiErrorMessage(error),true)});
  try{
    await floating.start();
    const saved=readDesktopLayout(desktopConfig?.layout);
    if(saved){
      desktopDocks.restore(saved.docks);
      await floating.restore(saved.groups);
      await desktopOverview.restore(saved.overview);
    }
  }catch(error){desktopError(error);}
  const brand=$('.brand'),identity=brand.querySelector<HTMLElement>('.desk-identity')!;brand.replaceChildren(identity);
  const ai=document.createElement('button');ai.id='desktop-ai';ai.className='badge';$('#connection').before(ai);$('#connection').hidden=true;void installNativeMenus(ai).catch(desktopError);
  $('#empty small').hidden=true;
  $('#desk-tabs').append($('.toolbar-view'));
}

const floatingSimpleTools=['clip-create','file-create','ruler-create','doodle-create','wayfinder-create','cutout-toggle','cutout-create','image-trim','camera-capture','clear-ai-pointing','front','forward','backward','back','delete','delete-animated','mouse-lock','grid-snap','label-descriptions','card-fit-text','text-measure','clipboard','undo','redo'] as const;
async function applyFloatingAction(action:PanelAction,panel:DesktopPanel){
 if(action.kind==='operations'){
  if(!['tools','inspector'].includes(panel))throw Error('Unexpected panel action');
  for(const reset of action.resets??[]){if(reset.keys.some(key=>key!=='textFit'))throw Error('Unexpected property reset');const operation=action.operations.find(operation=>operation.kind==='update'&&operation.id===reset.id);if(operation?.kind!=='update')throw Error('Unexpected property reset');for(const key of reset.keys)(operation.patch as Record<string,unknown>)[key]=undefined;}
  execute(action.operations,action.selectId?'desk':'exact');if(action.selectId)desk.select([action.selectId]);render();return;
 }
 if(action.kind==='format'){if(panel!=='tools'||action.index<0||action.index>3||!formatControls.action(action.index,action.capture))throw Error(t('controls:alignment.failed.align'));render(false);return;}
 if(action.kind==='stamp'){if(panel!=='tools'||!stampControls.press(action.designId,action.dated))throw Error(t('controls:alignment.failed.align'));render(false);return;}
 if(action.kind==='stampDate'){if(panel!=='tools')throw Error('Unexpected panel action');stampControls.setDate(action.dated);render(false);return;}
 if(action.kind==='sticker'){if(!stickerControls.commit(action.action))throw Error(t('controls:alignment.failed.align'));render(false);return;}
 if(action.kind==='seriesChoice'){authoring.setChosen(action.id);render(false);return;}
 if(action.kind==='create'){
  if(panel!=='tools')throw Error('Unexpected panel action');
  newObject(action.type,action.extra);render();await native().core.invoke('desktop_focus_main');return;
 }
 if(action.kind==='align'){if(panel!=='alignment')throw Error('Unexpected panel action');alignmentPanel?.action(action.action);return;}
 if(action.kind==='search'){if(panel!=='search')throw Error('Unexpected panel action');await textListPanel?.uiAction(action);render(false);if(action.action==='choose')await native().core.invoke('desktop_focus_main');return;}
 if(action.kind==='inspectorFilter'){if(panel!=='inspector')throw Error('Unexpected panel action');writeObjectFilter(app,action.filter);app.dispatchEvent(new CustomEvent('object-filter-change',{detail:{kind:'apply'}}));return;}
 if(action.kind==='cutoutCopy'){const target=desk.selected().length===1?desk.get(desk.selected()[0]):undefined;if(!target?.cutout?.enabled||target.type==='web')throw Error(t('editing:copyFailed'));const node=drawnNodes.get(target.id);if(!node)throw Error(t('editing:copyFailed'));return rasterCutout(target,node);}
 if(action.kind==='inspectorTab'){if(panel!=='inspector')throw Error('Unexpected panel action');sidebarControls.show(action.tab);render(false);return;}
 if(action.kind==='select'){
  if(panel!=='inspector')throw Error('Unexpected panel action');desk.get(action.id);
  // A click in a second WebView never reaches the main window's pointerdown handler.
  textSelection.exit();
  const selected=desk.selected();desk.select(action.add?selected.includes(action.id)?selected.filter(id=>id!==action.id):[...selected,action.id]:[action.id]);render(false);focusHumanSelection();return;
 }
 if(action.kind==='files'){
  if(panel!=='tools')throw Error('Unexpected panel action');
  const files=action.files.map(file=>new File([new Uint8Array(dataBytes(file.data)).buffer],file.name,{type:file.type}));
  await insertFiles(files,undefined,action.startIndex);return;
 }
 if(action.kind==='deskLink'){if(panel!=='tools')throw Error('Unexpected panel action');return placeDeskLink(action.path);}
 if(action.kind==='tool'){
  if(action.name==='selection-mode'){lineInput.finish();textSelection.exit();stopCamera();render(false);return;}
  if(action.name==='line-continuous'||action.name==='line-free'){lineInput.start(action.name==='line-free'?'free':'continuous');await native().core.invoke('desktop_focus_main');return;}
  if(action.name==='numbering-settings'){authoring.setOpen(!authoring.isOpen());const context=`${desk.sessionId}:${sessionEpoch}`;setTimeout(()=>{if(context!==`${desk.sessionId}:${sessionEpoch}`)return;sidebarControls.show('properties');app.dispatchEvent(new CustomEvent('desktop-show-panel',{detail:'inspector'}));floating?.refresh();},0);return;}
  if(!floatingSimpleTools.includes(action.name as typeof floatingSimpleTools[number]))throw Error('Unknown tool command');
  const button=app.querySelector<HTMLButtonElement>('#'+action.name);if(!button||button.disabled||!button.onclick)throw Error('This command is unavailable');
  await button.onclick.call(button,new PointerEvent('click'));
  render(false);if(editor.isActive()||captureCamera.isActive()||imageTrim?.isActive())await native().core.invoke('desktop_focus_main');return;
 }
 throw Error('Unexpected panel action');
}

// Update application chrome without replacing the document or reconnecting the browser.
document.addEventListener(languageChangeEvent, () => { translateUi(app); updatePinVisibilityButton(); render(false); });

// Desktop lifetime belongs to the application, independently of future MCP peers.
if(desktopMode)void startDesktopHost({
  context:()=>`${desk.sessionId}:${desk.documentGeneration}:${sessionEpoch}`,
  ready:platform=>{
    if(platform==='linux') {
      wheelZoom.onMotionChange = active => objectsLayer.toggleAttribute('data-wheel-zoom', active);
      useBitmapUrls = true;
    }
    render(false);uiText($('#connection'),'files:desktopReady');
    document.addEventListener('desktop-config-error',e=>desktopError((e as CustomEvent).detail));
    if(desktopConfig?.warnings.length)desktopError(desktopConfig.warnings.join(' '));
  },
  setClosing:closing=>{desktopModal=closing;document.body.inert=closing;},
  beforeClose:async()=>{
    await flushPreferences();
    return {docks:desktopDocks!.snapshot(),groups:floating!.snapshot(),overview:desktopOverview!.snapshot()};
  },
  report:error=>notify(uiErrorMessage(error),true),
  canClose:async()=>{
    if(!canSwitchDesk()||agents?.working()){
      notify(t('files:desktopCloseBusy'),true);return false;
    }
    if(!sessions.all().some(session=>session.desk.hasUnsavedChanges()))return true;
    const pending=sessions.all().map(session=>({session,revision:session.desk.revision,generation:session.desk.documentGeneration}));
    const choice=await choiceDialog({title:t('files:unsavedTitle'),message:t('files:desktopCloseMessage'),cancel:'cancel',choices:[
      {value:'save',label:t('files:saveCloseApp')},{value:'discard',label:t('files:desktopDiscardClose'),danger:true},{value:'cancel',label:t('files:cancel')}
    ]});
    if(choice==='cancel'||!canSwitchDesk()||pending.some(p=>p.session.desk.revision!==p.revision||p.session.desk.documentGeneration!==p.generation))return false;
    if(choice==='save'){for(const p of pending){if(p.session.desk.hasUnsavedChanges()&&await deskFiles.saveForClose(p.session.desk)===null)return false;}return canSwitchDesk()&&pending.every(p=>p.session.desk.revision===p.revision&&p.session.desk.documentGeneration===p.generation&&!p.session.desk.hasUnsavedChanges());}
    return choice==='discard';
  }
}).catch(error=>notify(uiErrorMessage(error),true));
