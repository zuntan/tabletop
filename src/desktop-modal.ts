import {t,getUiLanguage,setUiLanguage,isUiLanguage} from './i18n';
import {native} from './desktop-host';
import {tr} from './desktop-menu';
import {renderDeskAppearance,renderAbout} from './desk-menu';
import {initialSettings,type Settings} from './settings';
import {preferences,initializePreferences,savePreferences,prefsSchema,restoreGroup,factory,visual,type Group} from './desktop-preferences';
import {installDesktopTextInput} from './desktop-text-input';
import './style.css';
import './ui-theme.css';
import './authoring.css';
import './desktop-modal.css';

const api=native().core;
await initializePreferences();
const data=await api.invoke<{kind:'app'|'desk'|'about'|'approval'|'ai';settings?:Settings;offline?:boolean;name?:string;code?:string;previousCode?:string;restoreDesks?:string[];agents?:{name:string;code:string;desks:string[]}[]}>('desktop_modal_data');
const language=new URLSearchParams(location.search).get('language');
if(isUiLanguage(language)&&language!==getUiLanguage())await setUiLanguage(language);
const root=document.querySelector<HTMLElement>('#modal')!;
const prefs=preferences();
visual(prefs);
function node<K extends keyof HTMLElementTagNameMap>(tag:K,parent:HTMLElement,text?:string){
 const e=document.createElement(tag);if(text)e.textContent=text;parent.append(e);return e;
}
const tabs=node('div',root),body=node('section',root),footer=node('div',root);
tabs.id='tabs';body.id='desk-menu-panel';footer.id='actions';
const status=node('span',footer);status.setAttribute('role','alert');
const report=(e:unknown)=>{status.textContent=String(e);};
installDesktopTextInput(document,report);
let finishing=false;
function button(parent:HTMLElement,label:string,action:()=>unknown,primary=false){
 const b=node('button',parent,label);b.type='button';if(primary)b.className='primary';
 b.onclick=()=>{if(!finishing)void Promise.resolve().then(action).catch(report);};return b;
}
async function finish(value:unknown=null){
 if(finishing)return;finishing=true;
 try{await api.invoke('desktop_modal_finish',{value});}catch(e){finishing=false;report(e);}
}
function ask(question:string){
 return new Promise<boolean>(resolve=>{
  const d=node('dialog',root);node('p',d,question);
  const actions=node('div',d);actions.className='row';
  button(actions,tr('はい','Yes'),()=>d.close('yes'));
  const no=button(actions,tr('いいえ','No'),()=>d.close('no'),true);
  d.onclose=()=>{d.remove();resolve(d.returnValue==='yes');};d.showModal();no.focus();
 });
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.isComposing&&!document.querySelector('dialog[open],:popover-open'))void finish().catch(report);
});
function tab(label:string,show:()=>void,validate=()=>true){
 const b=button(tabs,label,()=>{if(validate())activate();});
 function activate(){
  for(const item of tabs.children)item.setAttribute('aria-pressed',String(item===b));
  show();body.scrollTop=0;
 }
 if(tabs.firstChild===b)activate();
}
function settings(){
 const app=data.kind==='app';
 const draft:Settings=app?{...initialSettings(),...structuredClone(prefs.defaults)}:data.settings!;
 const general=node('div',body);general.dataset.group='general';
 let section:Group|'general'=app?'general':'look';
 const source=app?factory():prefs.defaults;
 const preview=()=>{visual(prefs);void api.invoke('desktop_modal_preview',{value:{font:prefs.font,theme:prefs.theme}}).catch(report);};
 function select(label:string,items:string[],values:string[],value:string){
  const field=node('label',general,label);const sel=node('select',field);
  items.forEach((item,i)=>sel.add(new Option(item,values[i])));sel.value=value;return sel;
 }
 const lang=select(t('menu:language'),['日本語','English'],['ja','en'],getUiLanguage());
 node('p',general,t('menu:partialNote'));
 const theme=select(tr('外観','Appearance'),[tr('ライト','Light'),tr('ダーク','Dark'),tr('システムに従う','Use system theme')],['light','dark','system'],prefs.theme);
 theme.onchange=()=>{prefs.theme=theme.value as typeof prefs.theme;preview();};
 const font=node('input',node('label',general,tr('UIフォント','UI font')));font.type='text';font.value=prefs.font;font.maxLength=1000;font.placeholder='Noto Sans JP, Meiryo';
 font.oninput=()=>{
  const value=font.value.trim();
  const ok=prefsSchema.shape.font.safeParse(value).success&&(!value||CSS.supports('font-family',value+', sans-serif'));
  font.setCustomValidity(ok?'':t('menu:invalidFontCandidates'));
  if(ok){prefs.font=value;preview();}
 };
 node('p',general,tr('フォント名を優先順にカンマ区切りで入力。空欄はシステム標準です。','Enter font names in priority order, separated by commas. Leave blank for the system font.'));
 node('strong',general,tr('表示見本　ファイル　検索　Tabletop 123','Sample   File   Search   Tabletop 123'));
 node('p',general,tr('外観とUIフォントは全ウィンドウでプレビューします。机上のカードには影響しません。','Preview applies to all windows, without changing desk objects.'));
 node('p',general,tr('ほかの３タブは新規作成する机の基本設定です。既存の机には影響しません。','The other three tabs provide defaults for new desks only.'));
 const port=node('input',node('label',general,tr('AI接続の待受ポート（127.0.0.1）','AI listening port (127.0.0.1)')));
 port.id='listen-port';port.type='number';port.min='1';port.max='65535';port.required=true;port.value=String(prefs.port);
 if(data.offline)node('p',general,tr('AI接続の待受を開始できませんでした。別のポートを指定できます。','AI listener unavailable. You can choose another port.'));
 node('p',general,tr('既定は4318。変更後も接続中のAIは維持されます。','Default 4318. Changing the port preserves existing connections.'));
 const sync=renderDeskAppearance(body,{settingsSnapshot:()=>draft},patch=>{
   if(patch.wallpaper!==undefined)Object.assign(draft.background,{selectionColor:null,pointingColor:null});
   Object.assign(draft.background,patch);sync();
 },()=>{},patch=>{Object.assign(draft.grid,patch);sync();},patch=>{draft.fonts={...factory().fonts,...draft.fonts,...patch};sync();});
 const notes=body.querySelectorAll('.desk-menu-note');
 notes[1].textContent=tr('優先順にカンマ区切りで指定。空欄は標準です。','Enter font names in priority order, separated by commas. Leave blank for the default.');
 if(app){notes[2].remove();body.querySelector('#initial-focus-id')?.closest('label')?.remove();}
 const valid=()=>[...body.querySelectorAll('input')].every(i=>i.reportValidity());
 const reset=button(footer,app?tr('初期値に戻す','Restore defaults'):tr('基本設定に戻す','Use desk defaults'),async()=>{
  if(section==='general')return;
  if(await ask(app?tr('このタブの設定を初期値に戻しますか？','Reset this tab to factory defaults?'):tr('このタブの設定を、アプリの基本設定に戻しますか？','Restore this tab from the app’s desk defaults?'))){
    restoreGroup(draft,source,section);
    body.querySelectorAll('input').forEach(i=>i.setCustomValidity(''));sync();
  }
 });reset.id='reset';
 for(const [key,label] of [['general',tr('一般','General')],['look',tr('外観','Appearance')],['grid',tr('グリッド・スナップ','Grid & snap')],['fonts',tr('フォント','Fonts')]] as const){
  if(key==='general'&&!app)continue;
  tab(label,()=>{
    section=key;reset.hidden=key==='general';
    body.querySelectorAll<HTMLElement>('[data-group]').forEach(e=>e.hidden=e.dataset.group!==key);
  },valid);
 }
 button(footer,t('files:cancel'),()=>finish());
 button(footer,'OK',async()=>{
   if(!valid())return;
   if(app){
     const defaults={background:draft.background,grid:draft.grid,fonts:draft.fonts};
     const next=prefsSchema.parse({...prefs,defaults,language:lang.value,port:port.valueAsNumber});
     let online=!data.offline;
     if(next.port!==prefs.port||!online){
       try{await api.invoke('agent_listen',{port:next.port});online=true;}
       catch(error){if(next.port!==prefs.port)throw error;}
     }
     await savePreferences(next);
     await finish({language:lang.value,online});
   }else await finish({settings:draft});
 },true);
}
function about(){
 body.className='desk-about';renderAbout(body);
 const edition=node('div',body,tr('アプリ版','Desktop Edition'));edition.id='edition';
 body.querySelector('h3')!.after(edition);
 const notice=node('pre',body);notice.hidden=true;
 const display=(license:boolean)=>{
   notice.hidden=true;
   for(const child of body.children)if(child instanceof HTMLElement&&child!==notice)child.hidden=license!==child.matches('.about-project-license,.about-links');
 };
 tab(t('menu:aboutTitle'),()=>display(false));tab(t('menu:license'),()=>display(true));
 body.onclick=e=>{
  const link=e.target instanceof Element?e.target.closest('a'):null;if(!link)return;e.preventDefault();
  if(link.origin===location.origin&&link.pathname.includes('/licenses/')){
    void fetch(link.href).then(r=>r.text()).then(text=>{notice.textContent=text;notice.hidden=false;notice.scrollIntoView();}).catch(report);
  }else void api.invoke('desktop_open_url',{url:link.href}).catch(report);
 };
 button(footer,t('desktop:close'),()=>finish(),true);
}
if(data.kind==='app'||data.kind==='desk')settings();
else if(data.kind==='about')about();
else if(data.kind==='approval'){
 body.className='approval';
 node('strong',body,data.name||tr('接続要求','Connection request'));
 node('div',body,data.code).id='code';
 if(data.previousCode){
   node('p',body,tr('再接続の申請です。以前のコード','Reconnection requested. Previous code')+' '+data.previousCode);
   node('p',body,tr('許可すると引き継ぐ机','Desks restored on approval')+' — '+(data.restoreDesks?.join(' / ')||tr('なし','None')));
 }
 node('p',body,tr('AIが伝えた確認コードと一致しますか？ 心当たりのない要求は拒否してください。','Does this match the code from your AI? Reject unexpected requests.'));
 button(footer,tr('拒否','Reject'),()=>finish(),true).focus();
 button(footer,tr('許可','Allow'),()=>finish({allow:true}));
}else{
 const peers=data.agents??[];
 const rows=new Map<string,()=>void>();
 const empty=()=>node('p',body,tr('接続中のAIはありません。','No connected agents.'));
 if(!peers.length)empty();
 for(const peer of peers){
  const row=node('div',body);row.className='row';node('strong',row,peer.name+'  '+peer.code);
  button(row,tr('切断','Disconnect'),async()=>{
   if(await ask(tr('このAIとの接続を切断しますか？','Disconnect this agent?')+' '+peer.code))await finish({disconnect:peer.code});
  });
  const detail=node('p',body,peer.desks.join(' / ')||tr('担当なし','No assigned desks'));
  rows.set(peer.code,()=>{row.remove();detail.remove();});
 }
 await native().event.listen<string>('agent-gone',({payload})=>{
   rows.get(payload)?.();
   if(rows.delete(payload)&&!rows.size)empty();
 });
 button(footer,t('desktop:close'),()=>finish(),true);
}
