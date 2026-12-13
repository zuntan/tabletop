import type {ControlDesk} from './control-desk';
import type { Desk, Operation } from './model';
import { alignmentUnits, planAlignment, isSizeAction, type AlignAction } from './alignment';
import { createIcon, type IconName } from './icons';
import { t, languageChangeEvent } from './i18n';
import { uiText, uiAttribute, type UiKey } from './i18n/dom';
import { propertyEditable } from './property-selection';
import type { TextMeasurement } from './text-measure';
import { snapInterval } from './grid-settings';
import './alignment.css';

type Hooks={apply:(operations:Operation[],revision:number)=>void;redraw:()=>void;report:(text:string,error?:boolean)=>void;
  ready:()=>boolean;visible?:()=>boolean;action?:(action:AlignAction|'fit'|'reset')=>void;reference?:()=>string|undefined;measure:(ids:string[])=>TextMeasurement[]};
export function createAlignmentPanel(panel:HTMLElement,desk:ControlDesk,hooks:Hooks){
 const section=panel.querySelector<HTMLElement>('section')??document.createElement('section');section.id='alignment-controls';if(!section.parentElement)panel.append(section);
 const heading=document.createElement('h2');uiText(heading,'controls:alignment.title');
 const count=document.createElement('small');count.id='alignment-count';
 const basis=document.createElement('div');basis.className='alignment-basis';
 const basisText=document.createElement('span');basisText.id='alignment-basis';
 const reset=document.createElement('button');reset.id='alignment-reset';reset.type='button';uiText(reset,'controls:alignment.reset');
 const hint=document.createElement('small');uiText(hint,'controls:alignment.pickHint');basis.append(basisText,reset,hint);
 section.append(heading,count,basis);
 section.addEventListener('keydown',event=>{if((event.key===' '||event.key==='Enter')&&(event.target as Element).closest('button'))event.stopPropagation();});
 let selectedKey='',reference:string|undefined;
 const isOpen=()=>hooks.visible?.()??!panel.closest('[hidden],.desktop-dock-collapsed');
 const syncSelection=()=>{
  const key=JSON.stringify(desk.selected().slice().sort());
  if(key!==selectedKey){selectedKey=key;reference=undefined;}
  if(reference&&!alignmentUnits(desk.snapshot(),desk.selected()).some(u=>u.id===reference))reference=undefined;
 };
 const referenceId=()=>{syncSelection();return isOpen()?reference:undefined;};
 function refresh(){
  syncSelection();if(hooks.reference)reference=hooks.reference();count.textContent=t('controls:alignment.count',{count:desk.selected().length});
  basisText.textContent=t(reference?'controls:alignment.objectBasis':'controls:alignment.selectionBasis');
  reset.disabled=!reference;
 }
 const resetReference=()=>{if(hooks.action){hooks.action('reset');return;}reference=undefined;refresh();hooks.redraw();};reset.onclick=resetReference;
 function result(action:AlignAction|'fit',skipped:number,failed:boolean){
  const suffix=action==='fit'?'fit':isSizeAction(action)?'size':'align';
  const key=`controls:alignment.${failed?'failed':skipped?'partial':'done'}.${suffix}` as UiKey;
  hooks.report(t(key),failed);
 }
 const run=(action:AlignAction)=>{
  if(hooks.action){hooks.action(action);return;}
  if(!hooks.ready())return;
  const scene=desk.snapshot(),revision=desk.revision;
  const plan=planAlignment(scene,desk.selected(),action,referenceId());
  if(plan.failed){result(action,plan.skipped,true);return;}
  try{if(plan.operations.length)hooks.apply(plan.operations,revision);result(action,plan.skipped,false);}
  catch{result(action,plan.skipped,true);}
  refresh();
 };
 function group(label:UiKey,className:string){
  const h=document.createElement('h3');uiText(h,label);const row=document.createElement('div');row.className=className;section.append(h,row);return row;
 }
 function button(row:HTMLElement,id:string,icon:IconName,key:UiKey,action:()=>void){
  const b=document.createElement('button');b.type='button';b.id=`alignment-${id}`;b.dataset.align=id;
  b.append(createIcon(icon,23),uiText(document.createElement('span'),key));uiAttribute(b,'aria-label',key);uiAttribute(b,'title',key);b.onclick=action;row.append(b);return b;
 }
 const align=group('controls:alignment.align','alignment-grid');
 const choices:[AlignAction,IconName,string][]=[
  ['left','layout-align-left','left'],['center-x','layout-align-center','centerX'],['right','layout-align-right','right'],
  ['top','layout-align-top','top'],['center-y','layout-align-middle','centerY'],['bottom','layout-align-bottom','bottom']];
 for(const [action,icon,label] of choices)button(align,action,icon,`controls:alignment.${label}` as UiKey,()=>run(action));
 button(section,'center','focus-centered','controls:alignment.center',()=>run('center')).className='alignment-wide';
 const distribute=group('controls:alignment.distribute','alignment-distribution');
 for(const [action,icon,label] of [
  ['centers-x','layout-distribute-vertical','centersX'],['centers-y','layout-distribute-horizontal','centersY'],
  ['gaps-x','spacing-horizontal','gapsX'],['gaps-y','spacing-vertical','gapsY']] as [AlignAction,IconName,string][])
  button(distribute,action,icon,`controls:alignment.${label}` as UiKey,()=>run(action));
 const sizes=group('controls:alignment.sizes','alignment-grid');
 for(const [action,icon,label] of [['width','arrows-horizontal','width'],['height','arrows-vertical','height'],['size','arrows-maximize','size']] as [AlignAction,IconName,string][])
  button(sizes,action,icon,`controls:alignment.${label}` as UiKey,()=>run(action));
 function fit(){
  if(hooks.action){hooks.action('fit');return;}
  if(!hooks.ready())return;
  const scene=desk.snapshot(),revision=desk.revision,selection=desk.selected();
  const targets=alignmentUnits(scene,selection).filter(u=>u.object.type==='text'&&!u.object.cutout&&propertyEditable(u.object,'height',scene,true));
  let skipped=alignmentUnits(scene,selection).length-targets.length;
  const operations:Operation[]=[];
  // Measurement is synchronous; only this stable snapshot may be committed.
  let measured:TextMeasurement[]=[];
  try{for(let i=0;i<targets.length;i+=200)measured.push(...hooks.measure(targets.slice(i,i+200).map(u=>u.id)));}
  catch{result('fit',skipped,true);return;}
  for(const unit of targets){const m=measured.find(m=>m.id===unit.id),height=m?.requiredHeight;
   if(m?.status!=='measured'||!m.canFitByHeight||height===undefined||height>100000){skipped++;continue;}
   const grid=desk.settingsSnapshot().grid,step=grid.enabled?snapInterval(grid):1;
   const next=Math.max(step,Math.ceil(height/step)*step);if(next>100000){skipped++;continue;}
   if(next!==unit.object.height)operations.push({kind:'update',id:unit.id,patch:{height:next}});
  }
  if(!targets.length||skipped===alignmentUnits(scene,selection).length){result('fit',skipped,true);return;}
  try{if(operations.length)hooks.apply(operations,revision);result('fit',skipped,false);}catch{result('fit',skipped,true);}
  refresh();
 }
 button(section,'fit','text-resize','authoring:fit',fit).className='alignment-wide';
 const fitHint=document.createElement('small');uiText(fitHint,'controls:alignment.fitHint');section.append(fitHint);
 document.addEventListener(languageChangeEvent,refresh);
 refresh();
 return {action(action:AlignAction|'fit'|'reset'){if(action==='fit')fit();else if(action==='reset')resetReference();else run(action);},bindDesk(next:ControlDesk){desk=next;selectedKey='';reference=undefined;},isOpen,refresh,referenceId,choose(id:string){
  syncSelection();if(!isOpen()||!desk.selected().includes(id))return;
  reference=alignmentUnits(desk.snapshot(),desk.selected()).find(u=>u.members.includes(id))?.id;
  refresh();hooks.redraw();
 }};
}
