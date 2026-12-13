import {t} from './i18n';
import {uiText,uiAttribute,type UiKey} from './i18n/dom';
import {addFormNumberPresets,addPresetPalette} from './number-presets';
import {createStrokeWidthMode} from './stroke-width-mode';
import {createLineStylePicker} from './line-style-picker';
import {createEndpointPicker} from './endpoint-picker';
import {createTextFitPicker} from './shape-picker';
import {createCalloutPicker} from './callout-picker';
export function createPropertyDecorations(form:HTMLFormElement){
addFormNumberPresets(form);
const clipMenuUpdates = ([
  ['rulerMode','shell:layout',{free:'shell:free',gap:'shell:gap',center:'shell:center'}],
  ['rulerMaterial','shell:rulerMaterial',{acrylic:'shell:acrylic',bamboo:'shell:bamboo',steel:'shell:steel'}],
  ['rulerThickness','shell:rulerThickness',{'24':'24','36':'36','48':'48'}],
  ['clipOffsetMode','shell:offsetMode',{'fixed':'shell:fixedOffset','percent':'shell:previousPercent','base-short-side':'shell:firstPercent'}],
  ['clipAutoSize','shell:sizeMode',{'false':'shell:manualSize','true':'shell:autoSize'}],
  ['clipStyle','shell:clipStyle',{binder:'shell:binder',wire:'shell:wire'}],
  ['clipAnchor','shell:clipAnchor',{'top-left':'shell:topLeft',top:'shell:top','top-right':'shell:topRight',right:'shell:right','bottom-right':'shell:bottomRight',bottom:'shell:bottom','bottom-left':'shell:bottomLeft',left:'shell:left'}],
] as const).map(([name,labelKey,labels])=>{
  const input=form.elements.namedItem(name) as HTMLSelectElement;
  const {menu,choices,wrapper}=addPresetPalette(input,Object.keys(labels),t(labelKey),labelKey);input.hidden=true;wrapper.classList.add('line-style-picker');
  for(const button of choices.querySelectorAll<HTMLButtonElement>('button')) {const label=(labels as Record<string,string>)[button.dataset.value!]; if(label.startsWith('shell:')){uiText(button,label as UiKey);uiAttribute(button,'aria-label',label as UiKey);}else{button.textContent=label;button.setAttribute('aria-label',label);}}
  if(name==='clipAnchor'){
    choices.classList.add('clip-anchor-choices');
    const positions:Record<string,[number,number]>={'top-left':[1,1],top:[1,2],'top-right':[1,3],left:[2,1],right:[2,3],'bottom-left':[3,1],bottom:[3,2],'bottom-right':[3,3]};
    const paper=document.createElement('span');paper.className='clip-anchor-paper';paper.setAttribute('aria-hidden','true');choices.append(paper);
    for(const button of choices.querySelectorAll<HTMLButtonElement>('button')){
      const [row,column]=positions[button.dataset.value!];button.style.gridRow=String(row);button.style.gridColumn=String(column);
    }
  }
  return ()=>{const label=(labels as Record<string,string>)[input.value]??'---';if(label.startsWith('shell:'))uiText(menu,label as UiKey);else{menu.removeAttribute('data-i18n');menu.textContent=label;}choices.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.setAttribute('aria-pressed',String(input.value===button.dataset.value)));};
});
const updateStrokeWidthMode=createStrokeWidthMode(form.elements.namedItem('fixedWidth') as HTMLInputElement,'authoring:fixedLine');
const updateConnectorLineStyle = createLineStylePicker(form.elements.namedItem('dash') as HTMLSelectElement);
const updateStartMarker = createEndpointPicker(form.elements.namedItem('startMarker') as HTMLSelectElement, t('messages:startMarker'), 'start');
const updateTextFit = createTextFitPicker(form.elements.namedItem('textFit') as HTMLSelectElement);
const updateCallout = createCalloutPicker(form.elements.namedItem('calloutMode') as HTMLSelectElement);
const updateEndMarker = createEndpointPicker(form.elements.namedItem('endMarker') as HTMLSelectElement, t('messages:endMarker'), 'end');
return ()=>{clipMenuUpdates.forEach(update=>update());updateConnectorLineStyle();updateStrokeWidthMode();updateStartMarker();updateTextFit();updateCallout();updateEndMarker();};
}
