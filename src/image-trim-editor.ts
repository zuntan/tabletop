import {uiText,uiAttribute} from './i18n/dom';
import type {Desk,DeskObject,Operation} from './model';
import {trimTarget,trimCanReplace,trimSelection,applyTrim,validTrim,trimOperation,type PixelRect} from './image-trim';
import {checkAssetBytes} from './data-limits';
import {randomUuid} from './portable-crypto';
import {t} from './i18n';
import {uiErrorMessage} from './i18n/errors';
import {iconButton} from './toolbar';
import {headerIcon} from './header-icon';
import './image-trim.css';

type Point={x:number;y:number};
type Drag={id:number;mode:string;start:Point;last:Point;selection:PixelRect|null;origin:Point;view:Point};
export function createImageTrim(desk:Desk,anchor:HTMLElement,hooks:{ready:()=>boolean;before:()=>void;commit:(operations:Operation[],id:string)=>void;report:(message:string,error?:boolean)=>void}){
 let active=false;
 const trigger=document.createElement('button');trigger.id='image-trim';trigger.type='button';iconButton(trigger,'▣',t('editing:trim.title'));uiText(trigger.querySelector('.tool-caption')!,'editing:trim.title');uiAttribute(trigger,'title','editing:trim.title');uiAttribute(trigger,'aria-label','editing:trim.title');anchor.before(trigger);
 function update(){const ids=desk.selected();const target=ids.length===1?desk.get(ids[0]):undefined;trigger.disabled=!target||!trimTarget(target)||target.height<=34;}
 trigger.onclick=()=>{if(!hooks.ready())return;const ids=desk.selected();if(ids.length===1){const source=desk.get(ids[0]);if(trimTarget(source)){hooks.before();open(source);}}};
 function open(source:DeskObject){
  if(active)return;active=true;
  const generation=desk.documentGeneration,previous=document.activeElement as HTMLElement|null;
  let bitmap:ImageBitmap|undefined,disposed=false,working=false,drag:Drag|undefined,selection:PixelRect|null=null,crop:PixelRect={x:0,y:0,width:1,height:1};
  let zoom=1,view:Point={x:0,y:0},history:PixelRect[]=[],future:PixelRect[]=[],lastRevision=-1,replaceAllowed=false;
  const dialog=document.createElement('dialog');dialog.id='image-trim-editor';dialog.setAttribute('aria-label',t('editing:trim.title'));
  const toolbar=document.createElement('div');toolbar.className='image-trim-toolbar';
  const heading=document.createElement('strong');heading.textContent=t('editing:trim.title');toolbar.append(heading);
  const button=(id:string,caption:string,action:()=>void)=>{const b=document.createElement('button');b.type='button';b.id=id;b.textContent=caption;b.onclick=action;return b;};
  const undo=button('image-trim-undo',t('doodle:undo'),()=>step(false)),redo=button('image-trim-redo',t('doodle:redo'),()=>step(true));
  headerIcon(undo,'undo',t('doodle:undo'));headerIcon(redo,'redo',t('doodle:redo'));
  const fit=button('image-trim-fit',t('editing:trim.fit'),()=>fitImage());toolbar.append(undo,redo,fit);
  const size=document.createElement('span');size.id='image-trim-size';size.setAttribute('role','status');toolbar.append(size);
  const stage=document.createElement('div');stage.className='image-trim-stage';
  const canvas=document.createElement('canvas');canvas.id='image-trim-surface';canvas.tabIndex=0;canvas.setAttribute('aria-label',t('editing:trim.surface'));stage.append(canvas);
  const status=document.createElement('div');status.id='image-trim-status';status.setAttribute('role','status');status.textContent=t('editing:trim.loading');
  const footer=document.createElement('div');footer.className='image-trim-footer';
  const hint=document.createElement('span');hint.textContent=t('editing:trim.hint');hint.className='image-trim-hint';
  const replace=document.createElement('input');replace.type='checkbox';replace.id='image-trim-replace';
  const replaceLabel=document.createElement('label');replaceLabel.append(replace,document.createTextNode(t('editing:trim.replace')));replaceLabel.title=t('editing:trim.replaceHint');
  const cancel=button('image-trim-cancel',t('doodle:cancel'),()=>close());
  const main=button('image-trim-apply',t('editing:trim.confirm'),()=>void action());
  footer.append(hint,replaceLabel,cancel,main);dialog.append(toolbar,stage,status,footer);document.body.append(dialog);dialog.showModal();canvas.focus();
  const observer=new ResizeObserver(()=>{if(bitmap)fitImage();});observer.observe(stage);
  function current(){if(desk.documentGeneration!==generation)throw Error(t('editing:trim.changed'));let o:DeskObject;try{o=desk.get(source.id);}catch{throw Error(t('editing:trim.changed'));}if(!trimTarget(o)||o.src!==source.src)throw Error(t('editing:trim.changed'));return o;}
  function close(){if(working)return;disposed=true;active=false;observer.disconnect();document.removeEventListener('keydown',key,true);document.removeEventListener('keyup',keyUp,true);bitmap?.close();dialog.close();dialog.remove();previous?.isConnected&&previous.focus({preventScroll:true});}
  function sync(){
   main.textContent=t(selection?'editing:trim.execute':'editing:trim.confirm');main.dataset.action=selection?'execute':'confirm';
   cancel.disabled=working;main.disabled=!bitmap||working||!!drag;undo.disabled=!history.length||working||!!drag;redo.disabled=!future.length||working||!!drag;fit.disabled=!bitmap||working;
   const r=selection??crop;size.textContent=bitmap?`${r.width} × ${r.height} px`:'…';
   canvas.dataset.crop=JSON.stringify(crop);canvas.dataset.selection=selection?JSON.stringify(selection):'';canvas.dataset.zoom=String(zoom);canvas.dataset.view=JSON.stringify(view);
   if(lastRevision!==desk.revision){lastRevision=desk.revision;try{replaceAllowed=trimCanReplace(current(),desk.snapshot());}catch{replaceAllowed=false;}}
   replace.disabled=working||!replaceAllowed||desk.documentGeneration!==generation;
  }
  function error(e:unknown){status.textContent=uiErrorMessage(e);status.classList.add('error');}
  async function load(){
   const image=new Image();image.crossOrigin='anonymous';image.referrerPolicy='no-referrer';image.decoding='async';
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error(t('editing:trim.loadFailed')));timer=setTimeout(()=>reject(Error(t('editing:trim.loadFailed'))),15000);image.src=source.src!;});
    if(disposed)return;
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>64_000_000)throw Error(t('editing:trim.tooLarge'));
    const result=await createImageBitmap(image);if(disposed){result.close();return;}bitmap=result;
    crop={x:0,y:0,width:bitmap.width,height:bitmap.height};status.textContent='';fitImage();
   }catch(e){if(!disposed)error(e);}finally{if(timer)clearTimeout(timer);if(!disposed)sync();}
  }
  function fitImage(){if(!bitmap)return;zoom=Math.min(16,(stage.clientWidth-32)/crop.width,(stage.clientHeight-32)/crop.height);zoom=Math.max(.001,zoom);view={x:(stage.clientWidth-crop.width*zoom)/2,y:(stage.clientHeight-crop.height*zoom)/2};draw();}
  function draw(){
   const w=stage.clientWidth,h=stage.clientHeight,dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));const c=canvas.getContext('2d');if(!c)return;
   c.scale(dpr,dpr);c.fillStyle='#d5dbe4';c.fillRect(0,0,w,h);
   if(bitmap){
    c.save();c.translate(view.x,view.y);
    const iw=crop.width*zoom,ih=crop.height*zoom;
    const tile=document.createElement('canvas');tile.width=tile.height=24;const tc=tile.getContext('2d')!;tc.fillStyle='#fff';tc.fillRect(0,0,24,24);tc.fillStyle='#e2e8f0';tc.fillRect(0,0,12,12);tc.fillRect(12,12,12,12);c.fillStyle=c.createPattern(tile,'repeat')!;c.fillRect(0,0,iw,ih);
    c.drawImage(bitmap,crop.x,crop.y,crop.width,crop.height,0,0,iw,ih);
    if(selection){const r=selection,x=r.x*zoom,y=r.y*zoom,rw=r.width*zoom,rh=r.height*zoom;c.fillStyle='#0f172a88';c.beginPath();c.rect(0,0,iw,ih);c.rect(x,y,rw,rh);c.fill('evenodd');c.strokeStyle='#2563eb';c.lineWidth=2;c.strokeRect(x,y,rw,rh);for(const p of handles(r)){c.fillStyle='#fff';c.fillRect(p.x*zoom-4,p.y*zoom-4,8,8);c.strokeRect(p.x*zoom-4,p.y*zoom-4,8,8);}}
    c.restore();
   }
   sync();
  }
  function handles(r:PixelRect){return[{mode:'nw',x:r.x,y:r.y},{mode:'n',x:r.x+r.width/2,y:r.y},{mode:'ne',x:r.x+r.width,y:r.y},{mode:'e',x:r.x+r.width,y:r.y+r.height/2},{mode:'se',x:r.x+r.width,y:r.y+r.height},{mode:'s',x:r.x+r.width/2,y:r.y+r.height},{mode:'sw',x:r.x,y:r.y+r.height},{mode:'w',x:r.x,y:r.y+r.height/2}];}
  function point(e:PointerEvent):Point{const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left-view.x)/zoom,y:(e.clientY-r.top-view.y)/zoom};}
  function reshape(ctrl:boolean){
   const d=drag;if(!d||d.mode==='pan')return;
   if(d.mode==='move'&&d.selection){const r=d.selection;selection={...r,x:Math.max(0,Math.min(crop.width-r.width,Math.round(r.x+d.last.x-d.start.x))),y:Math.max(0,Math.min(crop.height-r.height,Math.round(r.y+d.last.y-d.start.y)))};}
   else{
    let b={...d.last},a=d.origin;
    if(d.selection&&['n','s'].includes(d.mode)){a={x:d.selection.x,y:d.origin.y};b.x=d.selection.x+d.selection.width;}
    if(d.selection&&['e','w'].includes(d.mode)){a={x:d.origin.x,y:d.selection.y};b.y=d.selection.y+d.selection.height;}
    selection=trimSelection(a,b,crop,ctrl&&(d.mode==='new'||d.mode.length===2));
   }
   draw();
  }
  canvas.onpointerdown=e=>{
   if(!bitmap||working||drag||![0,1].includes(e.button))return;e.preventDefault();const p=point(e);let mode=e.button===1?'pan':'new',origin=p;
   if(selection&&e.button===0){const r=selection,handle=handles(r).map(h=>({...h,distance:Math.hypot((p.x-h.x)*zoom,(p.y-h.y)*zoom)})).filter(h=>h.distance<=9).sort((a,b)=>a.distance-b.distance)[0];
    if(handle){mode=handle.mode;origin={x:mode.endsWith('w')?r.x+r.width:r.x,y:mode.startsWith('n')?r.y+r.height:r.y};}
    else if(p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height)mode='move';
   }
   drag={id:e.pointerId,mode,start:p,last:p,origin,selection:selection?{...selection}:null,view:{...view}};
   if(mode==='new')selection=null;canvas.setPointerCapture(e.pointerId);draw();
  };
  canvas.onpointermove=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   if(drag.mode==='pan'){const r=canvas.getBoundingClientRect();view={x:drag.view.x+(e.clientX-r.left-drag.view.x)-drag.start.x*zoom,y:drag.view.y+(e.clientY-r.top-drag.view.y)-drag.start.y*zoom};draw();}
   else{drag.last=point(e);reshape(e.ctrlKey);}
  };
  const end=(e:PointerEvent)=>{if(!drag||drag.id!==e.pointerId)return;drag=undefined;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);sync();};
  canvas.onpointerup=end;canvas.onpointercancel=e=>{if(drag?.id===e.pointerId){selection=drag.selection;view=drag.view;}end(e);draw();};canvas.onlostpointercapture=end;
  canvas.onwheel=e=>{if(!bitmap||working||drag)return;e.preventDefault();const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,old=zoom;zoom=Math.max(.001,Math.min(32,zoom*Math.exp(-e.deltaY*.0015)));view={x:x-(x-view.x)*zoom/old,y:y-(y-view.y)*zoom/old};draw();};
  canvas.onauxclick=e=>e.preventDefault();canvas.oncontextmenu=e=>e.preventDefault();
  function step(forward:boolean){if(working||drag)return;const from=forward?future:history,to=forward?history:future;if(!from.length)return;to.push({...crop});crop=from.pop()!;selection=null;fitImage();}
  function key(e:KeyboardEvent){
   e.stopImmediatePropagation();
   if(e.key==='Control'&&drag)reshape(true);
   if(e.key==='Escape'){e.preventDefault();if(working)return;if(drag){selection=drag.selection;view=drag.view;const id=drag.id;drag=undefined;if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);draw();}else if(selection){selection=null;draw();}else close();}
   else if(e.key==='Enter'){e.preventDefault();if(!e.repeat)void action();}
   else if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();step(e.key.toLowerCase()==='y'||e.shiftKey);}
  }
  function keyUp(e:KeyboardEvent){if(e.key==='Control'&&drag)reshape(false);}
  document.addEventListener('keydown',key,true);document.addEventListener('keyup',keyUp,true);
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!working){if(selection){selection=null;draw();}else close();}});
  async function action(){
   if(!bitmap||working||drag)return;
   if(selection){history.push({...crop});future=[];crop=applyTrim(crop,selection);selection=null;fitImage();return;}
   working=true;sync();status.classList.remove('error');status.textContent=t('editing:trim.generating');
   try{
    if(!validTrim(crop,bitmap)||crop.width>16384||crop.height>16384||crop.width*crop.height>64_000_000)throw Error(t('editing:trim.tooLarge'));
    const output=document.createElement('canvas');output.width=crop.width;output.height=crop.height;const c=output.getContext('2d');if(!c)throw Error(t('editing:trim.outputFailed'));c.imageSmoothingEnabled=false;c.drawImage(bitmap,crop.x,crop.y,crop.width,crop.height,0,0,crop.width,crop.height);
    const blob=await new Promise<Blob>((resolve,reject)=>output.toBlob(b=>b?resolve(b):reject(Error(t('editing:trim.outputFailed'))),'image/png'));checkAssetBytes(blob.size);
    const src=await new Promise<string>((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(String(f.result));f.onerror=reject;f.readAsDataURL(blob);});
    const target=current();if(replace.checked&&!trimCanReplace(target,desk.snapshot()))throw Error(t('editing:trim.replaceBlocked'));
    const id=replace.checked?target.id:`image-${randomUuid()}`;
    hooks.commit([trimOperation(target,bitmap,crop,src,replace.checked,id)],id);working=false;close();hooks.report(t('editing:trim.created',{width:crop.width,height:crop.height}));
   }catch(e){error(e);working=false;sync();}
  }
  sync();void load();
 }
 return{bindDesk(next:Desk){desk=next;},update,isActive:()=>active};
}
