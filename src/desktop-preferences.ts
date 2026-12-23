import "./desktop-font.css";
import {z} from 'zod';
import {deskFontsSchema} from './desk-fonts';
import {initialSettings,backgroundSchema,type Settings} from './settings';
import {gridSettingsSchema} from './grid-settings';
import type {Operation} from './model';
import {native} from './desktop-host';
import {getUiLanguage,languageStorageKey,isUiLanguage,setUiLanguage} from './i18n';
import {installUiStorage} from './ui-storage';
import {historyKey,DeskFileHistory,type DeskHistoryEntry} from './desk-file-history';

export const preferencesKey='tabletop.desktop.preferences.v1';
const addressSchema=z.union([z.ipv4(),z.ipv6()]).refine(raw=>{
 const ip=raw.toLowerCase();
 return !/^(?:22[4-9]|23[0-9])\./.test(ip)&&ip!=='255.255.255.255'
   &&!/^f(?:f..|e[89ab].):/.test(ip)&&!ip.includes('%')&&!/^::ffff:/.test(ip);
});
export const validListenAddress=(ip:string)=>addressSchema.safeParse(ip).success;
const styleSchema=z.object({theme:z.enum(['light','dark','system']),font:deskFontsSchema.shape.sans});
export const prefsSchema=styleSchema.extend({language:z.enum(['en','ja']),address:addressSchema.default('127.0.0.1'),tls:z.boolean().default(false),port:z.number().int().min(1).max(65535).default(4318),defaults:z.object({
 background:backgroundSchema,grid:gridSettingsSchema,fonts:deskFontsSchema
})});
export type Preferences=z.infer<typeof prefsSchema>;
export type Visual=z.infer<typeof styleSchema>;
export function factory(){
 const {background,grid}=initialSettings();
 return {background,grid,fonts:deskFontsSchema.parse({})};
}
type Snapshot={
 settings:Record<string,unknown> & {controls?:Record<string,string>};
 layout?:unknown;
 recent?:DeskHistoryEntry[];
 warnings?:string[];
 settingsError?:boolean;
};
let stored:Preferences;
let invalidKeys:string[]=[];
let writes:Promise<unknown>=Promise.resolve();
const change=<T>(change:unknown)=>native().core.invoke<T>('desktop_config_change',{change});
const snapshot=()=>native().core.invoke<Snapshot>('desktop_config');
export function flushPreferences(){return writes;}
function queue(save:()=>Promise<unknown>){
 writes=writes.then(save).catch(error=>document.dispatchEvent(new CustomEvent('desktop-config-error',{detail:error})));
}
function decode(value:Snapshot['settings'],invalid:string[]=[]):Preferences{
 const base={theme:'light',font:'',language:getUiLanguage(),port:4318,defaults:factory()};
 const source={...base,...value,defaults:{...base.defaults,...(value.defaults as object)}};
 const result=prefsSchema.safeParse(source);
 if(result.success)return result.data;
 const clean:Record<string,unknown>={...prefsSchema.parse(base)};
 for(const [key,schema] of Object.entries(prefsSchema.shape)){
   const part=schema.safeParse((source as Record<string,unknown>)[key]);
   if(part.success)clean[key]=part.data;else invalid.push(key);
 }
 return prefsSchema.parse(clean);
}
function legacy(){
 const values:Record<string,string>={};
 let prefs=decode({}),recent:DeskHistoryEntry[]=[];
 try{
   const legacy=localStorage.getItem(preferencesKey);
   const data=legacy?JSON.parse(legacy):{theme:localStorage.getItem('tabletop-ui-theme')==='dark'?'dark':'light'};
   const language=localStorage.getItem(languageStorageKey);
   if(isUiLanguage(language))data.language=language;
   prefs=decode(data);
   recent=new DeskFileHistory(localStorage).list();
   for(const key of Object.keys(localStorage)){
     if(/^tabletop\.(palette\.[a-zA-Z]+\.mode|editor\.submit-key|stamp\.dated|format-styles\.v1|overview\.open)$/.test(key))
       values[key]=localStorage.getItem(key)!;
   }
 }catch{/* Earlier builds may not have access to WebView storage. */}
 return {prefs,recent,values};
}
export async function initializePreferences(main=false){
 const data=await snapshot();
 const warnings=data.warnings??[];
 if(main&&!data.settingsError&&!Object.keys(data.settings).length){
   const {prefs,values,recent}=legacy();
   try{
     data.settings=await change({kind:'settings',initialize:true,patch:{...prefs,controls:values}});
     if(recent.length)data.recent=await change({kind:'recent',change:{action:'initialize',entries:recent}});
   }catch(error){warnings.push(String(error));}
 }
 invalidKeys=[];
 stored=decode(data.settings,invalidKeys);
 if(invalidKeys.length)warnings.push('Check settings.toml ('+invalidKeys.join(', ')+').');
 const startListener=!data.settingsError&&!invalidKeys.some(k=>['address','port','tls'].includes(k));
 const controls=new Map(Object.entries(data.settings.controls??{}));
 let recent=JSON.stringify(data.recent??[]),serial=0;
 installUiStorage({
   getItem:key=>key===historyKey?recent:controls.get(key)??null,
   setItem(key,value){
     controls.set(key,value);
     queue(()=>change({kind:'control',key,value}));
   },
   recentChange(action,entries){
     recent=JSON.stringify(entries);
     const seq=++serial;
     queue(async()=>{
       const updated=await change<DeskHistoryEntry[]>({kind:'recent',change:action});
       if(seq===serial)recent=JSON.stringify(updated);
     });
   }
 });
 if(getUiLanguage()!==stored.language)await setUiLanguage(stored.language);
 const api=native();
 await api.event.listen<DeskHistoryEntry[]>('desktop-recent-changed',e=>{recent=JSON.stringify(e.payload);});
 await api.event.listen<{key:string;value:string}>('desktop-control-changed',({payload})=>controls.set(payload.key,payload.value));
 return {layout:data.layout,warnings,startListener};
}
export async function reloadPreferences(){
 stored=decode((await snapshot()).settings);
 visual(stored);
 if(getUiLanguage()!==stored.language)await setUiLanguage(stored.language);
}
export function preferences():Preferences{return structuredClone(stored);}
// Send only changed leaves. A simultaneous writer may have changed a sibling
// property in the same settings tab. null resets an optional TOML key.
function delta(before:unknown,after:unknown):unknown{
 if(after===before)return undefined;
 if(after&&typeof after==='object'&&before&&typeof before==='object'){
   const result:Record<string,unknown>={};
   for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
     const diff=delta((before as Record<string,unknown>)[key],(after as Record<string,unknown>)[key]);
     if(diff!==undefined)result[key]=diff;
   }
   return Object.keys(result).length?result:undefined;
 }
 return after??null;
}
export async function savePreferences(next:Preferences,repair=false){
 const patch=(delta(stored,next)??{}) as Record<string,unknown>;
 // Correct malformed hand-edited values only on an explicit settings save.
 if(repair)for(const key of invalidKeys)patch[key]=next[key as keyof Preferences];
 if(Object.keys(patch).length)stored=decode(await change({kind:'settings',patch}));
 visual(stored);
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
export async function setDesktopTheme(theme:Visual['theme']){
 await savePreferences({...stored,theme});
 return desktopTheme();
}
export function watchStyle(){
 const media=matchMedia('(prefers-color-scheme: dark)');
 visual(preferences());
 media.addEventListener('change',()=>visual(current));
 void native().event.listen('desktop-settings-changed',event=>{
   const style=styleSchema.safeParse(event.payload);
   if(style.success){Object.assign(stored,style.data);visual(stored);}
 });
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
