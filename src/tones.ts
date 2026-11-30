import {z} from 'zod';
import {isShapeType} from './shape-definitions';

export const toneIds=['none','dots-fine','dots-coarse','stars','triangles','diamonds','hearts','slash','bold','cross','horizontal','vertical'] as const;
export const toneInputSchema=z.enum(toneIds);
// Retain future presets when loading desks and old local format memories.
export const storedToneSchema=z.string().min(1).max(100);
export type ToneId=typeof toneIds[number];
type Target={type:string;deskPath?:string;linkDisplay?:string};
export const toneFamily=(o:Target)=>isShapeType(o.type)||['text','file'].includes(o.type)||o.type==='link'&&!o.deskPath;
export const toneTarget=(o:Target)=>toneFamily(o)&&!(o.type==='link'&&o.linkDisplay==='qr');
export const knownTone=(value:unknown):value is ToneId=>toneIds.includes(value as ToneId);
export function toneArtwork(id:ToneId):{width:number;height:number;art:string}{
 let size=24,art='';
 switch(id){
  case 'dots-fine':return{width:12,height:24,art:'<circle cx="3" cy="6" r="1.3"/><circle cx="9" cy="18" r="1.3"/>'};
  case 'dots-coarse':return{width:22,height:44,art:'<circle cx="5.5" cy="11" r="3.8"/><circle cx="16.5" cy="33" r="3.8"/>'};
  case 'stars':size=26;art='<path d="M13 5l2.3 5 5.4.6-4 3.8 1.1 5.5-4.8-2.7-4.8 2.7 1.1-5.5-4-3.8 5.4-.6z"/>';break;
  case 'triangles':art='<path d="M12 7l5 9H7z"/>';break;
  case 'diamonds':art='<path d="M12 6l5 6-5 6-5-6z"/>';break;
  case 'hearts':size=26;art='<path d="M13 20C10 17 5 13 5 9.5C5 5 10.5 4 13 8C15.5 4 21 5 21 9.5C21 13 16 17 13 20Z"/>';break;
  case 'slash':return{width:12,height:12,art:'<path d="M-3 3l6-6M0 12L12 0M9 15l6-6" fill="none" stroke="currentColor" stroke-width="1"/>'};
  case 'bold':return{width:20,height:20,art:'<path d="M-5 5L5-5M0 20L20 0M15 25l10-10" fill="none" stroke="currentColor" stroke-width="3"/>'};
  case 'cross':return{width:20,height:20,art:'<path d="M0 0l20 20M0 20L20 0" fill="none" stroke="currentColor" stroke-width="1"/>'};
  case 'horizontal':return{width:14,height:14,art:'<path d="M0 7h14" fill="none" stroke="currentColor" stroke-width="1"/>'};
  case 'vertical':return{width:14,height:14,art:'<path d="M7 0v14" fill="none" stroke="currentColor" stroke-width="1"/>'};
  default:return{width:12,height:12,art:''};
 }
 // SVG patterns clip at the tile boundary. Wrap the shifted symbols onto both
 // edges so the next repeat completes each lobe/point instead of cutting it off.
 const rows=[{x:-size/4,y:0},{x:size/4,y:size}];
 const wrapped=rows.flatMap(row=>[-size,0,size].map(dx=>`<g transform="translate(${row.x+dx} ${row.y})">${art}</g>`)).join('');
 return{width:size,height:size*2,art:wrapped};
}
