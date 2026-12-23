import "./desktop-font.css";
import {z} from 'zod';
import {deskFontsSchema,readFontDefaults} from './desk-fonts';
import {initialSettings,backgroundSchema,type Settings} from './settings';
import {gridSettingsSchema} from './grid-settings';
import type {Operation} from './model';
import {native} from './desktop-host';

export const preferencesKey='tabletop.desktop.preferences.v1';
const styleSchema=z.object({theme:z.enum(['light','dark','system']),font:deskFontsSchema.shape.sans});
export const prefsSchema=styleSchema.extend({port:z.number().int().min(1).max(65535).default(4318),defaults:z.object({
 background:backgroundSchema,grid:gridSettingsSchema,fonts:deskFontsSchema
})});
export type Preferences=z.infer<typeof prefsSchema>;
export type Visual=z.infer<typeof styleSchema>;
export function factory(){
 const {background,grid}=initialSettings();
 return {background,grid,fonts:deskFontsSchema.parse({})};
}
export function preferences():Preferences{
 try{
  const raw=localStorage.getItem(preferencesKey);
  if(raw)return prefsSchema.parse(JSON.parse(raw));
  return {port:4318,theme:localStorage.getItem('tabletop-ui-theme')==='dark'?'dark':'light',font:'',defaults:{...factory(),fonts:readFontDefaults()??factory().fonts}};
 }catch{return {port:4318,theme:'light',font:'',defaults:factory()};}
}
let current:Visual;
export function visual(v:Visual){
 current=v;
 const root=document.documentElement;
 root.dataset.theme=v.theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):v.theme;
 if(v.font)root.style.setProperty('--desktop-ui-font',v.font+', system-ui, sans-serif');
 else root.style.removeProperty('--desktop-ui-font');
 root.toggleAttribute('data-ui-font',!!v.font);
}
export function desktopTheme(){
 return {theme:current.theme,effectiveTheme:document.documentElement.dataset.theme};
}
export function setDesktopTheme(theme:Visual['theme']){
 // Do not overwrite unrelated preferences with fallback defaults on a read error.
 const raw=localStorage.getItem(preferencesKey);
 const previous=raw===null?preferences():JSON.parse(raw);
 const next=prefsSchema.parse({...previous,theme});
 localStorage.setItem(preferencesKey,JSON.stringify({...previous,theme}));
 // Other windows receive the storage event. The writer needs an immediate update.
 visual(next);
 return desktopTheme();
}
export function watchStyle(){
 const media=matchMedia('(prefers-color-scheme: dark)');
 visual(preferences());
 media.addEventListener('change',()=>visual(current));
 window.addEventListener('storage',e=>{if(e.key===preferencesKey)visual(preferences());});
 void native().event.listen('desktop-preview-style',event=>{
  const parsed=styleSchema.safeParse(event.payload);
  visual(parsed.success?parsed.data:preferences());
 });
}
export type Group='look'|'grid'|'fonts';
export function restoreGroup(settings:Settings,source:Preferences['defaults'],group:Group){
 if(group==='fonts'){settings.fonts={...source.fonts};return;}
 if(group==='grid'){
   settings.grid.interval=source.grid.interval;settings.grid.snapDivisions=source.grid.snapDivisions??1;
 }
 const gridKeys=['originAxes','originAxesColor','showGrid','gridColor','gridStyle'];
 for(const key of Object.keys(backgroundSchema.shape) as (keyof Settings['background'])[]){
   if(gridKeys.includes(key)!==(group==='grid'))continue;
   if(source.background[key]===undefined)delete settings.background[key];
   else Object.assign(settings.background,{[key]:source.background[key]});
 }
}
export function appearanceOperations(before:Settings,next:Settings):Operation[]{
 const ops:Operation[]=[];
 const normalized=(s:Settings)=>({titleBackground:null,originAxes:false,originAxesColor:'#94a3b8',gridColor:'#cbd5e1',gridStyle:'dots' as const,...s.background});
 if(JSON.stringify(before.background)!==JSON.stringify(next.background))ops.push({kind:'background_update',patch:normalized(next)});
 if(JSON.stringify(before.grid)!==JSON.stringify(next.grid))ops.push({kind:'grid_update',patch:{interval:next.grid.interval,snapDivisions:next.grid.snapDivisions??1}});
 if(JSON.stringify(before.fonts)!==JSON.stringify(next.fonts))ops.push({kind:'fonts_update',patch:deskFontsSchema.parse(next.fonts??{})});
 return ops;
}
