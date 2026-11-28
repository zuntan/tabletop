import {getUiLanguage,languageChangeEvent} from './i18n';

/** Presentation trial only: exactly one live document, no simulated desk switching. */
export function createDesktopTabsPrototype(app:HTMLElement){
  const strip=document.createElement('div');strip.id='desktop-desk-tabs';
  const tabs=document.createElement('div');tabs.className='desktop-tab-list';tabs.setAttribute('role','tablist');
  const first=document.createElement('button');first.type='button';first.id='desktop-first-tab';
  first.setAttribute('role','tab');first.setAttribute('aria-selected','true');first.setAttribute('aria-controls','desktop-desk-panel');
  const name=document.createElement('span');name.className='desktop-tab-name';first.append(name);
  const samples=[document.createElement('button'),document.createElement('button')];
  for(const button of samples){button.type='button';button.disabled=true;button.setAttribute('role','tab');button.setAttribute('aria-selected','false');}
  tabs.append(first,...samples);
  const add=document.createElement('button');add.type='button';add.disabled=true;add.textContent='＋';add.className='desktop-tab-add';
  const note=document.createElement('small');note.className='desktop-tab-note';strip.append(tabs,add,note);
  const panel=app.querySelector<HTMLElement>('main')!;panel.id='desktop-desk-panel';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',first.id);
  panel.after(strip);
  app.classList.add('desktop-tabs-prototype');
  const update=()=>{
    const ja=getUiLanguage()==='ja';
    const title=app.querySelector('#desk-name')?.textContent?.trim();
    name.textContent=title||(ja?'無題の机':'Untitled desk');first.title=name.textContent;
    samples[0].textContent=ja?'資料の机':'Materials';samples[1].textContent=ja?'アイデアの机':'Ideas';
    const hint=ja?'見た目の試作：最初のタブのみ使用できます':'Appearance trial: only the first tab is available';
    tabs.setAttribute('aria-label',ja?'机のタブ':'Desk tabs');
    for(const button of samples)button.title=hint;
    add.setAttribute('aria-label',ja?'机を追加（見本）':'Add desk (sample)');add.title=hint;
    note.textContent=ja?'タブ表示の試作':'Tab appearance trial';note.title=hint;
  };
  const identity=app.querySelector('#desk-name');
  if(identity)new MutationObserver(update).observe(identity,{childList:true,characterData:true,subtree:true});
  document.addEventListener(languageChangeEvent,update);update();
}
