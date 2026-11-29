import type {DeskObject} from './model';
import {knownTone,toneTarget,toneArtwork,type ToneId} from './tones';
let sequence=0;
const ns='http://www.w3.org/2000/svg';
export function toneSwatch(id:ToneId){
 const s=document.createElementNS(ns,'svg');s.setAttribute('viewBox','0 0 72 44');s.setAttribute('aria-hidden','true');
 const key=`tone-swatch-${++sequence}`,a=toneArtwork(id);
 s.innerHTML=`<defs><pattern id="${key}" width="${a.width}" height="${a.height}" patternUnits="userSpaceOnUse"><rect width="${a.width}" height="${a.height}" fill="#eff5fc"/><g fill="#7892ae" color="#7892ae">${a.art}</g></pattern></defs><rect x="1" y="1" width="70" height="42" rx="4" fill="url(#${key})" stroke="#cbd5e1"/>`;
 return s;
}
/** Marks follow the outline color; fill opacity affects only the base paint. */
export function toneFill(group:SVGGElement,object:DeskObject){
 if(!toneTarget(object)||!knownTone(object.tone)||object.tone==='none')return object.fill;
 const a=toneArtwork(object.tone),id=`tone-fill-${++sequence}`;
 const defs=document.createElementNS(ns,'defs'),pattern=document.createElementNS(ns,'pattern');
 pattern.id=id;pattern.dataset.tonePattern=object.tone;
 pattern.setAttribute('patternUnits','userSpaceOnUse');pattern.setAttribute('width',String(a.width));pattern.setAttribute('height',String(a.height));
 const background=document.createElementNS(ns,'rect');background.setAttribute('width',String(a.width));background.setAttribute('height',String(a.height));background.setAttribute('fill',object.fill);background.setAttribute('fill-opacity',String(object.fillOpacity));
 const marks=document.createElementNS(ns,'g');marks.setAttribute('fill',object.stroke);marks.setAttribute('color',object.stroke);marks.innerHTML=a.art;
 pattern.append(background,marks);defs.append(pattern);group.append(defs);return `url(#${id})`;
}
/** Solid and unknown fills retain the ordinary opacity path. */
export const toneFillOpacity=(object:DeskObject)=>toneTarget(object)&&knownTone(object.tone)&&object.tone!=='none'?1:object.fillOpacity;
/** Keep the pattern in visible card coordinates when a cutout scales its frozen source. */
export function compensateCutoutTone(source:SVGGElement,x:number,y:number,sx:number,sy:number){
 for(const p of source.querySelectorAll<SVGPatternElement>('pattern[data-tone-pattern]'))p.setAttribute('patternTransform',`matrix(${1/sx} 0 0 ${1/sy} ${-x/sx} ${-y/sy})`);
}
