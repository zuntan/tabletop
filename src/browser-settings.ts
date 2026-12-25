import {renderDeskAppearance} from './appearance-fields';
import {appearanceOperations, factory, restoreGroup, type Group} from './appearance-defaults';
import {browserDefaults, readBrowserPreferences, saveBrowserPreferences} from './browser-preferences';
import {choiceDialog} from './confirm-dialog';
import {deskFontsSchema} from './desk-fonts';
import {t} from './i18n';
import {createIcon} from './icons';
import type {Desk, Operation} from './model';
import {initialSettings, type Settings} from './settings';
import {applyUiFont} from './ui-font';
import './browser-settings.css';

export type SettingsEditor={
  desk:Desk;
  apply:(ops:Operation[])=>void;
  preview:(patch?:Partial<Settings['background']>)=>void;
};

function node<K extends keyof HTMLElementTagNameMap>(tag:K,parent:HTMLElement,text?:string){
  const element=document.createElement(tag);
  if(text!==undefined)element.textContent=text;
  parent.append(element);
  return element;
}

/** Desk edits stay live and undoable. Preferences use a draft until OK. */
export function showBrowserSettings(environment:boolean,{desk,apply,preview}:SettingsEditor){
  const generation=desk.documentGeneration;
  const prefs=readBrowserPreferences();
  const saved=browserDefaults(prefs);
  const defaults={...factory(),...saved,fonts:saved.fonts??deskFontsSchema.parse({})};
  const draft={...initialSettings(),...structuredClone(defaults)};
  let section:Group|'general'=environment?'general':'look';
  let fontsTouched=false;
  const dialog=document.createElement('dialog');
  dialog.id='browser-settings';
  dialog.setAttribute('aria-labelledby','browser-settings-title');
  dialog.dataset.scope=environment?'preferences':'desk';
  const heading=node('div',dialog);heading.className='desk-menu-heading';
  const title=node('h2',heading,environment?t('menu:preferencesTitle'):t('menu:appearanceTitle'));
  title.id='browser-settings-title';
  const close=node('button',heading);close.append(createIcon('x',18));close.setAttribute('aria-label',t('close'));
  close.onclick=()=>dialog.close();
  const tabs=node('div',dialog);tabs.className='settings-tabs';tabs.setAttribute('role','tablist');
  tabs.setAttribute('aria-label',title.textContent!);
  const body=node('section',dialog);body.id='browser-settings-body';body.setAttribute('role','tabpanel');
  const actions=node('div',dialog);actions.className='settings-actions';
  const reset=node('button',actions,environment?t('menu:resetDefaults'):t('menu:useDefaults'));
  reset.id='settings-reset';
  const notice=node('p',dialog);notice.className='settings-note';notice.setAttribute('role','status');
  const general=node('div',body);general.dataset.group='general';
  const label=node('label',general,t('menu:uiFont'));
  label.className='desk-menu-field';
  const font=node('input',label);font.id='ui-font';font.type='text';font.maxLength=1000;
  font.className='desk-font-candidates';font.placeholder=t('menu:uiFontHint');font.value=prefs.uiFont;
  const sample=node('p',general,t('menu:uiSample'));sample.id='ui-font-sample';
  node('p',general,t('menu:uiFontNote')).className='desk-menu-note';
  function updateFont(){
    const value=font.value.trim();
    const family=value?value+', system-ui, sans-serif':'system-ui, sans-serif';
    const valid=deskFontsSchema.shape.sans.safeParse(value).success&&CSS.supports('font-family',family);
    font.setCustomValidity(valid?'':t('menu:invalidFontCandidates'));
    if(valid)sample.style.fontFamily=family;
  }
  font.oninput=updateFont;updateFont();
  if(!environment)general.remove();

  const {sync,dispose}=renderDeskAppearance(body,environment?{settingsSnapshot:()=>draft}:desk,
    patch=>{
      if(!environment)return apply([{kind:'background_update',patch}]);
      if(patch.wallpaper!==undefined)Object.assign(draft.background,{selectionColor:null,pointingColor:null});
      Object.assign(draft.background,patch);sync();
    },environment?()=>{}:preview,patch=>{
      if(!environment)return apply([{kind:'grid_update',patch}]);
      Object.assign(draft.grid,patch);sync();
    },patch=>{
      if(!environment)return apply([{kind:'fonts_update',patch}]);
      fontsTouched=true;Object.assign(draft.fonts,patch);sync();
    },{defaults:environment,fontNote:environment||prefs.fonts?t('menu:fontNames'):t('menu:fontNote')});

  const valid=()=>[...body.querySelectorAll<HTMLInputElement>('input')].every(input=>input.reportValidity());
  const buttons:HTMLButtonElement[]=[];
  for(const [key,name] of [['general','generalTab'],['look','lookTab'],['grid','gridTab'],['fonts','fontsTab']] as const){
    if(key==='general'&&!environment)continue;
    const tab=node('button',tabs,t(`menu:${name}`));
    tab.id='settings-tab-'+key;tab.setAttribute('role','tab');tab.setAttribute('aria-controls',body.id);
    buttons.push(tab);
    tab.onclick=()=>{
      if(!valid())return;
      section=key;
      for(const item of buttons){
        item.setAttribute('aria-selected',String(item===tab));item.tabIndex=item===tab?0:-1;
      }
      body.setAttribute('aria-labelledby',tab.id);
      for(const field of body.querySelectorAll<HTMLElement>('[data-group]'))field.hidden=field.dataset.group!==key;
      body.scrollTop=0;
      notice.textContent=!environment?t('menu:currentNote'):key==='general'?t('menu:localNote'):t('menu:defaultsNote');
      reset.hidden=key==='general';
    };
  }
  tabs.onkeydown=e=>{
    const index=buttons.indexOf(e.target as HTMLButtonElement),n=buttons.length;
    if(index<0||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();
    const next=buttons[e.key==='Home'?0:e.key==='End'?n-1:(index+(e.key==='ArrowLeft'?n-1:1))%n];
    next.click();if(next.tabIndex===0)next.focus();
  };
  reset.onclick=async()=>{
    const group=section;
    if(group==='general')return;
    const answer=await choiceDialog({title:reset.textContent!,message:environment?t('menu:confirmReset'):t('menu:confirmDefaults'),
      choices:[{value:'yes',label:t('menu:yes')},{value:'no',label:t('menu:no')}],cancel:'no'});
    if(answer!=='yes'||!dialog.open||section!==group||desk.documentGeneration!==generation)return;
    for(const input of body.querySelectorAll<HTMLInputElement>('input'))input.setCustomValidity('');
    if(environment){
      restoreGroup(draft,factory(),group);if(group==='fonts')fontsTouched=true;
    }else{
      const before=desk.settingsSnapshot(),next=structuredClone(before);
      restoreGroup(next,defaults,group);
      const ops=appearanceOperations(before,next);
      if(ops.length)apply(ops);
    }
    sync();
  };
  if(environment)node('button',actions,t('files:cancel')).onclick=()=>dialog.close();
  const accept=node('button',actions,environment?'OK':t('close'));accept.className='settings-primary';
  accept.onclick=()=>{
    if(!valid())return;
    if(environment){
      try{
        saveBrowserPreferences({uiFont:font.value.trim(),background:draft.background,grid:draft.grid,
          fonts:fontsTouched?draft.fonts:prefs.fonts});
      }catch{
        notice.textContent=t('menu:storageError');notice.classList.add('error');return;
      }
      applyUiFont(font.value.trim());
    }
    dialog.close();
  };
  for(const type of ['keydown','keyup','copy','cut','paste'])dialog.addEventListener(type,e=>e.stopPropagation());
  // The close event is queued. Revert a range preview synchronously, including Escape.
  dialog.oncancel=()=>{if(!environment)preview();};
  dialog.onclose=()=>{
    if(!environment&&desk.documentGeneration===generation)preview();
    dispose();
    dialog.remove();
  };
  document.body.append(dialog);
  buttons[0].click();dialog.showModal();buttons[0].focus();
  return {
    dialog,
    refresh(){
      if(!dialog.open)return;
      if(generation!==desk.documentGeneration)dialog.close();
      else if(!environment)sync();
    },
  };
}
