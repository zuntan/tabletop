import type {DeskObject} from './model';
import {fileFor} from './clear-files';import {clipFor} from './clip-bundles';import {isShapeType} from './shape-definitions';
export const objectFilterCategories=['files','clips','pins','text','shapes','lines','images','other'] as const;
export type ObjectFilter={apply:boolean;categories:string[]};
export function readObjectFilter(root:ParentNode):ObjectFilter{return {apply:root.querySelector('#object-filter-apply')?.getAttribute('aria-checked')==='true',categories:objectFilterCategories.filter(id=>root.querySelector(`#object-filter-${id}`)?.getAttribute('aria-pressed')==='true')};}
export function writeObjectFilter(root:ParentNode,value:ObjectFilter){const button=root.querySelector('#object-filter-apply');button?.setAttribute('aria-checked',String(value.apply));const state=button?.querySelector('.thinking-switch-state');if(state)state.textContent=value.apply?'ON':'OFF';for(const id of objectFilterCategories)root.querySelector(`#object-filter-${id}`)?.setAttribute('aria-pressed',String(value.categories.includes(id)));}
export function objectFilterIncludes(object:DeskObject,scene:DeskObject[],filter:ObjectFilter){
 if(!filter.apply)return true;const categories=filter.categories;
 if(categories.includes('files')&&fileFor(scene,object.id))return true;
 if(categories.includes('clips')&&clipFor(scene,object.id))return true;
 const category=object.type==='file'?'files':object.type==='clip'?'clips':object.type==='label'?'pins':object.type==='text'?'text':isShapeType(object.type)?'shapes':object.type==='line'?'lines':['image','svg','mermaid','wireloom','qrcode','prop'].includes(object.type)?'images':'other';
 return categories.includes(category);
}
