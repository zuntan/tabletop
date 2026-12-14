import {uiText,uiAttribute} from './i18n/dom';
import {overviewLayout,type OverviewRect} from './desk-overview-values';
export type OverviewSnapshot={all:OverviewRect|null;view:OverviewRect};
/** The same two-rectangle map in the workspace and native floating window. */
export function createOverviewMap(){
 const ns='http://www.w3.org/2000/svg',panel=document.createElement('div');panel.id='overview-panel';
 const map=document.createElementNS(ns,'svg');map.id='overview-map';map.setAttribute('viewBox','0 0 164 112');map.setAttribute('role','img');uiAttribute(map,'aria-label','controls:mapAlt');
 const all=document.createElementNS(ns,'rect'),view=document.createElementNS(ns,'rect');all.dataset.overviewAll='';view.dataset.overviewView='';map.append(all,view);
 const legend=document.createElement('div');legend.className='overview-legend';
 for(const[cls,key]of [['overview-all-key','controls:allItems'],['overview-view-key','controls:visibleArea']] as const){const span=document.createElement('span');span.className=cls;uiText(span,key);legend.append(span);}
 panel.append(map,legend);
 return {panel,map,render(snapshot:OverviewSnapshot){const layout=overviewLayout(snapshot.all,snapshot.view);for(const[node,rect]of [[all,layout.all],[view,layout.view]] as const){node.style.display=rect?'':'none';if(rect)for(const[key,value]of Object.entries(rect))node.setAttribute(key,String(value));}}};
}
