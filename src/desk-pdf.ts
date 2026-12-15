import { DeskError } from './desk-errors';
import {checkAssetBytes} from './data-limits';
import type { Desk } from './model';
import { cloneSvgForRaster } from './part-raster';
import { rgbPagePdf, pdfRasterSize, pdfOuterBounds } from './pdf-document';
import { drawStamp } from './stamps';
import { cutoutSourceObject } from './logical-cutout';
import { drawReactions } from './reactions';
import { drawStickers } from './stickers';
import { pinTransform } from './pin-series';
import { drawConnector } from './diagram-drawing';
import { buildJunctionRounding } from './junction-rounding';
import { calloutPath, drawCalloutLeader } from './text-callouts';

type Rect={x:number;y:number;width:number;height:number};
function transformedBox(node:SVGGElement,box:Rect){
 const matrix=node.transform.baseVal.consolidate()?.matrix??new DOMMatrix();
 const points=[[box.x,box.y],[box.x+box.width,box.y],[box.x,box.y+box.height],[box.x+box.width,box.y+box.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));
 const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y));
 return{x,y,width:Math.max(...points.map(p=>p.x))-x,height:Math.max(...points.map(p=>p.y))-y};
}
function union(boxes:Rect[]):Rect{
 if(!boxes.length)return{x:0,y:0,width:1024,height:768};
 const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
 return{x,y,width:Math.max(...boxes.map(b=>b.x+b.width))-x,height:Math.max(...boxes.map(b=>b.y+b.height))-y};
}

/** Snapshot the entire rendered scene at canonical 100% scale, not the current camera. */
export async function deskSceneRaster(desk:Desk,canvas:SVGSVGElement,descriptions:(id:string)=>boolean,capture?:Rect,captureScale=1){
 const revision=desk.revision,objects=desk.snapshot(),name=desk.settingsSnapshot().name;
 if(document.fonts.status!=='loaded'){
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{await Promise.race([document.fonts.ready,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new DeskError('fontsLoading')),5000);})]);}finally{clearTimeout(timer);}
 }
 const webCount=canvas.querySelectorAll('#objects iframe').length;
 const root=await cloneSvgForRaster(canvas);
 if(desk.revision!==revision)throw new DeskError('exportDeskChanged');
 root.removeAttribute('id');root.removeAttribute('style');root.setAttribute('width','1024');root.setAttribute('height','768');
 root.setAttribute('font-family',getComputedStyle(canvas).fontFamily);
 root.setAttribute('color',getComputedStyle(canvas).color);
 root.querySelector('#origin-guides')?.remove();root.querySelector('#origin-guide-mask')?.remove();
 root.querySelector('[data-line-input-preview]')?.remove();
 root.querySelector('#overlays')?.remove();root.querySelector('[data-wayfinder-marker]')?.remove();root.querySelectorAll('.open-link,.connector-hit').forEach(n=>n.remove());
 root.querySelector('#viewport')?.removeAttribute('transform');
 for(const pattern of root.querySelectorAll('pattern'))pattern.removeAttribute('patternTransform');
 const rounding=buildJunctionRounding(objects);
 for(const object of objects){
  const group=[...root.querySelectorAll<SVGGElement>('#objects > [data-id]')].find(n=>n.dataset.id===object.id);
  if(!group)continue;
  if(object.type==='label')group.setAttribute('transform',pinTransform(object,1));
  if(object.type==='line'){
    group.setAttribute('transform',`translate(${object.x} ${object.y})`);group.replaceChildren();drawConnector(group,object,1,rounding.get(object.id));
  }
  if(object.type==='text'||object.type==='file'){
    const source=object.cutout?group.querySelector<SVGGElement>('[data-cutout-source]'):group;
    if(source)drawStamp(source,object.cutout?cutoutSourceObject(object):object,false);
    if(!object.cutout&&object.callout){group.querySelector('.text-callout')?.setAttribute('d',calloutPath(object));drawCalloutLeader(group,object);}
  }
  drawReactions(group,object,descriptions(object.id),1);
  drawStickers(group,object,1);
 }
 root.querySelectorAll('.open-link,.connector-hit').forEach(n=>n.remove());
 root.querySelectorAll('[vector-effect]').forEach(n=>n.removeAttribute('vector-effect'));
 const host=document.createElement('div');host.style.cssText='position:fixed;left:-100000px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
 host.append(root);document.body.append(host);
 let box:Rect;
 try{
  const boxes:Rect[]=[];
  for(const object of objects){
   const group=[...root.querySelectorAll<SVGGElement>('#objects > [data-id]')].find(n=>n.dataset.id===object.id);if(!group)continue;
   let b:Rect=group.getBBox();
   if(object.cutout){
    const parts:Rect[]=[{x:0,y:0,width:object.width,height:object.height}];
    for(const badges of group.querySelectorAll<SVGGElement>(':scope > [data-reactions], :scope > [data-stickers]'))parts.push(transformedBox(badges,badges.getBBox()));
    b=union(parts);
   }
   const world=transformedBox(group,b),pad=Math.max(2,object.strokeWidth/2);
   boxes.push({x:world.x-pad,y:world.y-pad,width:world.width+pad*2,height:world.height+pad*2});
  }
  const bounds=union(boxes);box=capture??pdfOuterBounds(bounds);
 }finally{host.remove();}
 for(const id of ['desk-underlay','desk-background','desk-wallpaper','desk-grid']){
  const rect=root.querySelector(`#${id}`);if(!rect)continue;
  for(const [key,value]of Object.entries(box))rect.setAttribute(key,String(value));
 }
 if(capture&&desk.settingsSnapshot().background.originAxes){
  const axes=document.createElementNS('http://www.w3.org/2000/svg','path');
  axes.setAttribute('d',`M ${box.x} 0 H ${box.x+box.width} M 0 ${box.y} V ${box.y+box.height}`);
  axes.setAttribute('stroke',desk.settingsSnapshot().background.originAxesColor??'#94a3b8');axes.setAttribute('stroke-width','2');axes.setAttribute('fill','none');
  root.querySelector('#viewport')?.before(axes);
 }
 const raster=capture?captureRasterSize(box.width,box.height,captureScale):pdfRasterSize(box.width,box.height);
 root.setAttribute('viewBox',`${box.x} ${box.y} ${box.width} ${box.height}`);root.setAttribute('width',String(raster.width));root.setAttribute('height',String(raster.height));root.setAttribute('preserveAspectRatio','none');
 const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(root));
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{await Promise.race([image.decode(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new DeskError('exportTimeout')),15000);})]);}finally{clearTimeout(timer);}
 const bitmap=document.createElement('canvas');bitmap.width=raster.width;bitmap.height=raster.height;
 const ctx=bitmap.getContext('2d');if(!ctx)throw new DeskError('pdfCanvas');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,bitmap.width,bitmap.height);ctx.drawImage(image,0,0,bitmap.width,bitmap.height);
 return{bitmap,revision,bounds:box,raster,webCount,name};
}

export function captureRasterSize(width:number,height:number,requestedScale=1){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new DeskError('captureBounds');
 const scale=Math.min(requestedScale,8192/Math.max(width,height),Math.sqrt(16_000_000/(width*height)));
 return{width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale)),scale};
}

export async function deskPdf(desk:Desk,canvas:SVGSVGElement,descriptions:(id:string)=>boolean){
 const {bitmap,revision,bounds:box,raster,webCount,name}=await deskSceneRaster(desk,canvas,descriptions);
 const rgba=bitmap.getContext('2d')!.getImageData(0,0,raster.width,raster.height).data;
 const rgb=new Uint8Array(raster.width*raster.height*3);
 for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2];}
 const bytes=rgbPagePdf(rgb,raster.width,raster.height,name||'Tabletop',{width:box.width,height:box.height});
 return{bytes,revision,bounds:box,raster,webCount};
}

export async function deskPng(desk:Desk,canvas:SVGSVGElement,descriptions:(id:string)=>boolean){
 const {bitmap,revision,webCount}=await deskSceneRaster(desk,canvas,descriptions);
 const blob=await new Promise<Blob>((resolve,reject)=>bitmap.toBlob(blob=>blob?resolve(blob):reject(new DeskError('pngFailed')),'image/png'));
 checkAssetBytes(blob.size);
 return{bytes:new Uint8Array(await blob.arrayBuffer()),revision,webCount};
}

/** One raster snapshot supplies both the PDF and its identical image preview. */
export async function deskExportPreview(desk:Desk,canvas:SVGSVGElement,descriptions:(id:string)=>boolean,format:'pdf'|'png'){
 const {bitmap,revision,bounds,raster,webCount,name}=await deskSceneRaster(desk,canvas,descriptions);
 const blob=await new Promise<Blob>((resolve,reject)=>bitmap.toBlob(blob=>blob?resolve(blob):reject(new DeskError('pngFailed')),'image/png'));
 const png=new Uint8Array(await blob.arrayBuffer());
 let bytes=png;
 if(format==='pdf'){
  const rgba=bitmap.getContext('2d')!.getImageData(0,0,raster.width,raster.height).data,rgb=new Uint8Array(raster.width*raster.height*3);
  for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2];}
  bytes=rgbPagePdf(rgb,raster.width,raster.height,name||'Tabletop',{width:bounds.width,height:bounds.height});
 }
 return {bytes,png,revision,webCount,name};
}
