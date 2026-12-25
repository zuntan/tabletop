import {deskFontsSchema} from './desk-fonts';
import {initialSettings,backgroundSchema,type Settings} from './settings';
import type {Operation} from './model';

/** Document settings shared by the browser and desktop preference editors. */
export function factory(){
 const {background,grid}=initialSettings();
 return {background,grid,fonts:deskFontsSchema.parse({})};
}
export type Group='look'|'grid'|'fonts';
export function restoreGroup(settings:Settings,source:ReturnType<typeof factory>,group:Group){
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
