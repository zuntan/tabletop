import {headerMenu} from './browser-menus';
import {showBrowserSettings, type SettingsEditor} from './browser-settings';
import {desktopMode,pagesMode,publicAsset} from './runtime-mode';
import thirdParty from '../public/licenses/generated/manifest.json';
import deskArtwork from './assets/desk-link.svg?raw';
import { createIcon } from './icons';
import packageSource from '../package.json?raw';
import './desk-menu.css';
import { getUiLanguage, isUiLanguage, languageChangeEvent, setUiLanguage, t } from './i18n';

type DeskMenuOptions=SettingsEditor & {
  canOpen:()=>boolean;
  canChangeLanguage:()=>boolean;
  bhPreview:()=>void;
};

export function createDeskMenu(header:HTMLElement, options:DeskMenuOptions) {
  const button = document.createElement('button');
  button.id = 'desk-menu'; button.type = 'button'; button.className = 'header-icon';
  button.title = t('menu:title'); button.setAttribute('aria-label', t('menu:title'));
  button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-expanded', 'false');
  const icon = createIcon('minus', 20);
  icon.querySelector('path')!.setAttribute('d', 'M4 6h16 M4 12h16 M4 18h16');
  icon.setAttribute('data-icon', 'menu'); button.append(icon);
  (header.querySelector('#file-menu') ?? header.querySelector('#load-desk'))!.after(button);
  const panel = document.createElement('section'); panel.id = 'desk-menu-panel'; panel.popover = 'auto';
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', t('menu:title'));
  document.querySelector('#app')!.append(panel);
  const position=desktopMode?()=>{}:headerMenu(button,panel);
  let settings:ReturnType<typeof showBrowserSettings>|undefined;
  let page: 'root' | 'language' | 'other' = 'root';
  function heading(title: string) {
    page = 'other';
    panel.replaceChildren();panel.classList.remove('desk-about','browser-menu-root');
    const row = document.createElement('div'); row.className = 'desk-menu-heading';
    const h = document.createElement('h2'); h.textContent = title;
    const close = document.createElement('button'); close.type = 'button'; close.title = t('close'); close.setAttribute('aria-label', t('close'));
    close.append(createIcon('x', 18)); close.onclick = () => { panel.hidePopover(); button.focus(); };
    row.append(h, close); panel.append(row);
    panel.setAttribute('aria-label', title);
  }
  function action(label: string, run: () => void) {
    const item = document.createElement('button'); item.type = 'button'; item.textContent = label;
    item.className = 'desk-menu-item file-menu-item';
    item.onclick = () => {
      run();
      if(panel.matches(':popover-open')){position();panel.querySelector<HTMLElement>('select,button')?.focus();}
    };
    panel.append(item); return item;
  }
  function languageSettings() {
    heading(t('menu:language')); page = 'language';
    const label = document.createElement('label'); label.className = 'desk-menu-field';
    const caption = document.createElement('span'); caption.textContent = t('menu:language');
    const select = document.createElement('select'); select.id = 'ui-language';
    select.setAttribute('aria-label', t('menu:language'));
    for (const [value, name] of [['ja', '日本語'], ['en', 'English']]) {
      const option = document.createElement('option'); option.value = value; option.textContent = name; select.append(option);
    }
    select.value = getUiLanguage(); label.append(caption, select); panel.append(label);
    for (const key of ['menu:languageNote', 'menu:partialNote'] as const) {
      const note = document.createElement('p'); note.className = 'desk-menu-note'; note.textContent = t(key); panel.append(note);
    }
    const status = document.createElement('p'); status.className = 'desk-menu-note'; status.setAttribute('role', 'status'); panel.append(status);
    select.onchange = async () => {
      if (!options.canChangeLanguage()) { select.value = getUiLanguage(); status.textContent = t('menu:busy'); return; }
      if (!isUiLanguage(select.value)) { select.value = getUiLanguage(); return; }
      select.disabled = true;
      try { await setUiLanguage(select.value); }
      finally { select.disabled = false; panel.querySelector<HTMLSelectElement>('#ui-language')?.focus(); }
    };
  }
  function openSettings(environment:boolean){
    panel.hidePopover();
    button.focus();
    if(!options.canOpen())return;
    const editor=showBrowserSettings(environment,options);
    settings=editor;
    editor.dialog.addEventListener('close',()=>{if(settings===editor)settings=undefined;},{once:true});
  }
  function about(){
    heading(t('menu:aboutTitle'));panel.classList.add('desk-about');
    renderAbout(panel);
    const edition=document.createElement('p');edition.className='about-edition';
    edition.textContent=pagesMode?t('menu:pagesEdition'):t('menu:browserEdition');
    panel.querySelector('.about-app-name')!.after(edition);
  }
  function rootMenu() {
    panel.replaceChildren();panel.classList.remove('desk-about');panel.classList.add('browser-menu-root');
    page='root';panel.setAttribute('aria-label',t('menu:title'));
    action(t('menu:appearance'),()=>openSettings(false)).id='open-desk-settings';
    action(t('menu:preferences'),()=>openSettings(true)).id='open-browser-preferences';
    action(t('menu:languageAction'),languageSettings).id='open-language-settings';
    panel.append(document.createElement('hr'));
    action(t('menu:about'),about).id='open-about';
    // Keep the experimental entry for internal verification, outside the visible menu.
    action(t('menu:bhPreview'),()=>{panel.hidePopover();options.bhPreview();}).hidden=true;
  }
  panel.addEventListener('beforetoggle', event => {
    if ((event as ToggleEvent).newState === 'open') rootMenu();
  });
  document.addEventListener(languageChangeEvent, () => {
    button.title = t('menu:title'); button.setAttribute('aria-label', t('menu:title'));
    if (!panel.matches(':popover-open')) return;
    if (page === 'language') languageSettings();
    else if (page === 'root') rootMenu();
    position();
  });
  return {
    bindDesk(next:SettingsEditor['desk']){options.desk=next;},
    refresh:()=>settings?.refresh(),
    isEditing:()=>!!settings?.dialog.open,
  };
}

export function renderAbout(panel:HTMLElement){
    const artwork=document.createElement('img');artwork.className='about-desk-artwork';artwork.src=`data:image/svg+xml;base64,${btoa(deskArtwork)}`;
    artwork.alt=t('menu:artworkAlt');artwork.width=230;artwork.height=158;
    const text = document.createElement('h3');text.className='about-app-name';
    const releaseLink=document.createElement('a');releaseLink.textContent='Tabletop '+JSON.parse(packageSource).version+(__TABLETOP_COMMIT__?' ('+__TABLETOP_COMMIT__+')':'');releaseLink.href='https://github.com/zuntan/tabletop/releases';releaseLink.target='_blank';releaseLink.rel='noopener noreferrer';
    text.append(releaseLink);
    const description = document.createElement('p'); description.className='about-description';description.textContent = t('menu:aboutDescription');
    const link = document.createElement('a'); link.href = 'https://github.com/zuntan/tabletop'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = t('menu:repository');
    const credits=document.createElement('dl');credits.className='about-credits';
    for(const [role,name]of [
      [t('menu:programmer'),t('menu:senpai')],
      [t('menu:advisor'),t('menu:ossan')],
      [t('menu:direction'),t('menu:author')],
    ]){
      const title=document.createElement('dt');title.textContent=role;
      const value=document.createElement('dd');value.textContent=name;
      credits.append(title,value);
    }
    const projectLinks=document.createElement('div');projectLinks.className='about-project-links';
    const repositoryLine=document.createElement('p');repositoryLine.append(link);
    const fanLetters=document.createElement('a');fanLetters.textContent=t('menu:fanLetters');
    fanLetters.href='https://github.com/zuntan/tabletop/discussions/categories/fan-letters';fanLetters.target='_blank';fanLetters.rel='noopener noreferrer';
    const feedbackLine=document.createElement('p');feedbackLine.append(fanLetters);projectLinks.append(repositoryLine,feedbackLine);
    const projectLicense=document.createElement('section');projectLicense.className='about-project-license';
    const projectHeading=document.createElement('h4');projectHeading.className='about-library-label';projectHeading.textContent=t('menu:license');
    const projectText=document.createElement('p');
    const mit=document.createElement('a');mit.textContent='MIT License';mit.href='https://github.com/zuntan/tabletop/blob/main/LICENSE';mit.target='_blank';mit.rel='noopener noreferrer';
    projectText.append('Tabletop — ',mit,' · Copyright © 2026 zuntan');
    projectLicense.append(projectHeading,projectText);
    const links=document.createElement('div');links.className='about-links';
    const licenseHeading=document.createElement('h4');licenseHeading.className='about-library-label';licenseHeading.textContent=t('menu:libraryLicenses');
    const licenseList=document.createElement('div');licenseList.className='about-license-list';
    licenseList.tabIndex=0;licenseList.setAttribute('role','region');licenseList.setAttribute('aria-label',t('menu:libraryList'));
    const directNames=[...new Set(['Tabler Icons','mermaid', 'wireloom','markdown-it','@simonwep/pickr',...Object.keys(JSON.parse(packageSource).dependencies)])];
    for(const name of directNames){
      const entry=thirdParty.entries.find(entry=>entry.name===name);
      if(!entry)continue;
      const row=document.createElement('p'),a=document.createElement('a');
      a.textContent=`${entry.name} · ${entry.license}`;a.href=publicAsset('licenses/'+entry.notice);
      a.target='_blank';a.rel='noopener noreferrer';a.title=t('menu:noticeTitle', { name: entry.name, version: entry.version });
      row.append(a);licenseList.append(row);
    }
    const all=document.createElement('p'),allLink=document.createElement('a');
    allLink.textContent=t('menu:allLicenses');allLink.href=publicAsset('licenses/THIRD_PARTY_NOTICES.txt');allLink.target='_blank';allLink.rel='noopener noreferrer';
    all.append(allLink);links.append(licenseHeading,licenseList,all);
    panel.append(artwork,text,description,credits,projectLinks,projectLicense,links);
  }
