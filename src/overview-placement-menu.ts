import {t} from './i18n';
import {createPlacementList} from './panel-placement-menu';
export type OverviewPlacement='top-left'|'bottom-right'|'float'|'hidden';
export function createOverviewPlacementMenu(menu:HTMLElement,choose:(placement:OverviewPlacement)=>void){
 const list=createPlacementList(menu);
 return {update(selected:OverviewPlacement){list.setOptions((['top-left','bottom-right','float','hidden'] as const).map(id=>({id,label:t(id==='hidden'?'desktop:hide':id==='float'?'desktop:float':id==='top-left'?'desktop:mapTopLeft':'desktop:mapBottomRight'),selected:id===selected,action:()=>choose(id)})));},position:list.position};
}
