import type {DeskObject,Operation} from './model';
import {fileFor} from './clear-files';
import {IMAGE_TITLE_HEIGHT} from './image-geometry';
export type PixelRect={x:number;y:number;width:number;height:number};
export type PixelSize={width:number;height:number};
export const trimTarget=(o:DeskObject)=>o.type==='image'&&!!o.src&&!o.cutout&&o.height>IMAGE_TITLE_HEIGHT;
export const trimCanReplace=(o:DeskObject,scene:DeskObject[])=>trimTarget(o)&&!o.locked&&!fileFor(scene,o.id);
export function trimSelection(a:{x:number;y:number},b:{x:number;y:number},size:PixelSize,square=false):PixelRect|null{
 const clamp=(v:number,max:number)=>Math.max(0,Math.min(max,Math.round(v)));
 const x=clamp(a.x,size.width),y=clamp(a.y,size.height),bx=clamp(b.x,size.width),by=clamp(b.y,size.height);
 let dx=bx-x,dy=by-y;
 if(square){const n=Math.min(Math.abs(dx),Math.abs(dy));dx=Math.sign(dx)*n;dy=Math.sign(dy)*n;}
 return dx&&dy?{x:Math.min(x,x+dx),y:Math.min(y,y+dy),width:Math.abs(dx),height:Math.abs(dy)}:null;
}
export function validTrim(rect:PixelRect,size:PixelSize){
 return [rect.x,rect.y,rect.width,rect.height].every(Number.isSafeInteger)&&rect.x>=0&&rect.y>=0&&rect.width>=1&&rect.height>=1&&rect.x+rect.width<=size.width&&rect.y+rect.height<=size.height;
}
export function applyTrim(crop:PixelRect,selection:PixelRect):PixelRect{
 if(!validTrim(selection,crop))throw Error('Invalid trim rectangle');
 return{x:crop.x+selection.x,y:crop.y+selection.y,width:selection.width,height:selection.height};
}
/** Retain actual image scale, excluding the card title and letterbox padding. */
export function trimCardSize(source:DeskObject,natural:PixelSize,crop:PixelRect){
 const scale=Math.min(source.width/natural.width,Math.max(0,source.height-IMAGE_TITLE_HEIGHT)/natural.height);
 if(!(scale>0)||!Number.isFinite(scale)||!validTrim(crop,natural))throw Error('Invalid image trim geometry');
 return{width:Math.max(1,crop.width*scale),height:IMAGE_TITLE_HEIGHT+crop.height*scale};
}
export function trimOperation(source:DeskObject,natural:PixelSize,crop:PixelRect,src:string,replace:boolean,id:string):Operation{
 const size=trimCardSize(source,natural,crop);
 return replace?{kind:'update',id:source.id,patch:{src,...size}}:{kind:'add',object:{id,type:'image',text:source.text,src,x:source.x+source.width+24,y:source.y,...size}};
}
