import {installContextMenu} from './desktop-context-menu';
import {networkInfo,certificate,listen,copyEndpoint,type Conflict,type Network} from './desktop-network';
import {t,getUiLanguage,setUiLanguage,isUiLanguage} from './i18n';
import {native} from './desktop-host';
import {tr} from './desktop-menu';
import {renderDeskAppearance,renderAbout} from './desk-menu';
import {initialSettings,type Settings} from './settings';
import {validListenAddress,preferences,initializePreferences,savePreferences,prefsSchema,restoreGroup,factory,visual,type Group} from './desktop-preferences';
import {installDesktopTextInput} from './desktop-text-input';
import './style.css';
import './ui-theme.css';
import './authoring.css';
import './desktop-modal.css';

const api=native().core;
await initializePreferences();
const data=await api.invoke<{kind:'app'|'desk'|'about'|'approval'|'ai'|'conflict';settings?:Settings;conflict?:Conflict;ip?:string;lan?:boolean;tls?:boolean;name?:string;code?:string;previousCode?:string;restoreDesks?:string[];agents?:{name:string;code:string;desks:string[];ip:string;lan:boolean;tls:boolean}[]}>('desktop_modal_data');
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
function portInput(parent:HTMLElement,id:string,value:number){
 const field=node('input',parent);field.type='number';field.id=id;
 field.min='1';field.max='65535';field.required=true;field.value=String(value);
 return field;
}
function conflictDialog({connection,suggested}:Conflict){
 body.className='port-conflict';
 node('h3',body,tr('ポートが使用中です。','Port already in use.')+'  '+connection.port);
 node('p',body,tr('今回だけ別のポートを使えます。既定値は変わりません。','Choose another port for this launch only. This does not change the default.'));
 const field=portInput(node('label',body,tr('今回のポート','Port for this launch')),'temporary-port',suggested??connection.port);
 button(footer,tr('AI接続なしで起動','Continue without AI'),()=>finish()).id='start-offline';
 const submit=button(footer,'OK',async()=>{
   if(!field.reportValidity())return;
   submit.disabled=true;
   try{
     const result=await listen({...connection,port:field.valueAsNumber});
     if('active' in result)return finish();
     if(result.suggested)field.value=String(result.suggested);
     report(tr('指定のポートも使用中です。','This port is also in use.'));
     field.select();
   }finally{submit.disabled=false;}
 },true);
 field.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')submit.click();};
 field.focus();field.select();
}
function networkTab(info:Network){
 const pane=node('div',body);pane.dataset.group='network';
 const active=node('section',pane);active.id='listener-info';
 const next=node('section',pane);
 node('h3',next,tr('次回起動時に反映','Applies on next launch'));
 const fields=node('div',next);fields.className='network-fields';
 const address=node('input',node('label',fields,tr('待受アドレス','Listen address')));
 address.id='listen-address';address.required=true;address.maxLength=64;address.value=prefs.address;
 const candidates=node('datalist',next);candidates.id='listen-addresses';
 for(const ip of info.addresses)node('option',candidates).value=ip;
 address.setAttribute('list',candidates.id);address.spellcheck=false;
 const port=portInput(node('label',fields,tr('既定ポート','Default port')),'listen-port',prefs.port);
 const tlsField=node('label',fields);tlsField.className='tls-switch';
 const tls=node('input',tlsField);tls.type='checkbox';tls.id='listen-tls';tls.checked=prefs.tls;tlsField.append('TLS');
 const note=node('p',next);
 const certInfo=node('div',next);certInfo.className='certificate';
 let localTls=prefs.tls;
 const loopback=()=>/^127\./.test(address.value.trim())||/^(?:0*:){2,7}0*1$/.test(address.value.trim());
 function update(){
   const ip=address.value.trim();
   const valid=validListenAddress(ip);
   address.setCustomValidity(valid?'':tr('IPアドレスを入力してください。','Enter an IP address.'));
   tls.disabled=!loopback();tls.checked=tls.disabled||localTls;
   note.textContent=tls.disabled?tr('LAN待受ではTLSが必須です。接続のたびに許可が必要です。','LAN connections require TLS and manual approval.'):
     tr('このPCからのみ接続できます。','Only clients on this computer can connect.');
   certInfo.replaceChildren();
   if(!tls.checked&&!info.certificate&&!info.certificateError)return;
   const c=info.certificate;
   if(c){
     const date=new Date(c.expiresAt*1000).toLocaleDateString(getUiLanguage());
     node('strong',certInfo,(c.valid?tr('証明書の有効期限','Certificate expires'):tr('証明書が無効です','Invalid certificate'))+'  '+date);
     node('code',certInfo,c.fingerprint);
   }else node('p',certInfo,info.certificateError??tr('初回の有効化時に証明書を作成します。','A certificate will be created when TLS is enabled.'));
   if(c||info.certificateError){
     button(certInfo,tr('証明書を再生成…','Regenerate certificate…'),async()=>{
       if(!await ask(tr('証明書を再生成しますか？ 次回起動から以前の接続文字列は使えません。現在の接続は続きます。この操作はキャンセルで元に戻せません。','Regenerate the certificate now? Old URIs will stop working on the next launch. Active connections stay open. Cancel will not undo regeneration.')))return;
       info.certificate=await certificate(true);delete info.certificateError;update();
     }).id='regenerate-certificate';
   }
   if(c&&info.active?.certificate&&c.fingerprint!==info.active.certificate.fingerprint)
     node('p',certInfo,tr('新しい証明書は次回起動から使用します。','The new certificate takes effect at next launch.'));
 }
 function display(){
   active.replaceChildren();const running=info.active;
   const row=node('div',active);row.className='row';
   node('strong',row,tr('現在の待受','Current listener'));
   const current=node('span',row,running?[running.address,running.port,running.certificate?'TLS':'TCP'].join('  ·  '):'OFF');
   current.id='current-listener';
   if(running){
     const uris=node('div',active);uris.className='endpoint-row';
     const uri=node('input',uris);uri.type='text';uri.readOnly=true;uri.id='active-endpoint';
     uri.setAttribute('aria-label',tr('接続文字列','Connection URI'));
     const pick=(index:number)=>{uri.value=running.endpoints[index];uri.title=uri.value;};
     pick(0);uri.onfocus=()=>uri.select();
     if(running.endpoints.length>1){
       const host=node('select',row);host.setAttribute('aria-label',tr('コピーするアドレス','Address to copy'));
       running.endpoints.forEach((value,i)=>host.add(new Option(value.split('//')[1].split('#')[0],String(i))));
       host.onchange=()=>pick(host.selectedIndex);
     }
     const copy=button(uris,tr('コピー','Copy'),async()=>{
       try{await copyEndpoint(uri.value);}catch(error){uri.focus();uri.select();throw error;}
       copy.textContent=tr('コピー済み','Copied');
       setTimeout(()=>copy.textContent=tr('コピー','Copy'),1600);
     });
   }else{
     const temporary=portInput(node('label',active,tr('今回のポート','Port for this launch')),'temporary-port',prefs.port);
     const start=button(active,tr('待受を開始','Start listener'),async()=>{
       if(!temporary.reportValidity()||!address.reportValidity())return;
       start.disabled=true;
       try{
         const result=await listen({address:address.value.trim(),port:temporary.valueAsNumber,tls:tls.checked});
         if('conflict' in result){
           if(result.suggested)temporary.value=String(result.suggested);
           report(tr('ポートは使用中です。今回のポートを確認してください。','Port in use. Check the proposed port.'));return;
         }
         status.textContent='';
         Object.assign(info,await networkInfo());display();update();
       }finally{start.disabled=false;}
     });start.id='start-listener';
     node('p',active,tr('下の待受アドレスとTLSを使い、今回のポートで開始します。','Start now with the address and TLS choice below, using the port for this launch.'));
   }
 }
 address.oninput=update;tls.onchange=()=>{localTls=tls.checked;update();};
 display();update();
 return async()=>{
   const connection={address:address.value.trim(),port:port.valueAsNumber,tls:tls.checked};
   if(connection.tls&&!info.certificate&&!info.certificateError)info.certificate=await certificate(false);
   if(connection.tls&&!info.certificate?.valid)throw Error(tr('TLS証明書を確認してください。','Check the TLS certificate.'));
   return connection;
 };
}
async function settings(){
 const app=data.kind==='app';
 const draft:Settings=app?{...initialSettings(),...structuredClone(prefs.defaults)}:data.settings!;
 const general=node('div',body);general.dataset.group='general';
 let section:Group|'general'|'network'=app?'general':'look';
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
 node('p',general,tr('外観・グリッド・フォントの各タブは、新しい机の基本設定です。','Appearance, grid and font defaults apply to new desks only.'));
 const connection=app?networkTab(await networkInfo()):undefined;
 const sync=renderDeskAppearance(body,{settingsSnapshot:()=>draft},patch=>{
   if(patch.wallpaper!==undefined)Object.assign(draft.background,{selectionColor:null,pointingColor:null});
   Object.assign(draft.background,patch);sync();
 },()=>{},patch=>{Object.assign(draft.grid,patch);sync();},patch=>{draft.fonts={...factory().fonts,...draft.fonts,...patch};sync();});
 const notes=body.querySelectorAll('.desk-menu-note');
 notes[1].textContent=tr('優先順にカンマ区切りで指定。空欄は標準です。','Enter font names in priority order, separated by commas. Leave blank for the default.');
 if(app){notes[2].remove();body.querySelector('#initial-focus-id')?.closest('label')?.remove();}
 const valid=()=>[...body.querySelectorAll('input')].every(i=>i.reportValidity());
 const reset=button(footer,app?tr('初期値に戻す','Restore defaults'):tr('基本設定に戻す','Use desk defaults'),async()=>{
  if(section==='general'||section==='network')return;
  if(await ask(app?tr('このタブの設定を初期値に戻しますか？','Reset this tab to factory defaults?'):tr('このタブの設定を、アプリの基本設定に戻しますか？','Restore this tab from the app’s desk defaults?'))){
    restoreGroup(draft,source,section);
    body.querySelectorAll<HTMLInputElement>('[data-group='+section+'] input').forEach(i=>i.setCustomValidity(''));sync();
  }
 });reset.id='reset';
 for(const [key,label] of [['general',tr('一般','General')],['look',tr('外観','Appearance')],['grid',tr('グリッド・スナップ','Grid & snap')],['fonts',tr('フォント','Fonts')],['network',tr('AI接続','AI connection')]] as const){
  if((key==='general'||key==='network')&&!app)continue;
  tab(label,()=>{
    section=key;reset.hidden=key==='general'||key==='network';
    body.querySelectorAll<HTMLElement>('[data-group]').forEach(e=>e.hidden=e.dataset.group!==key);
  },valid);
 }
 button(footer,t('files:cancel'),()=>finish());
 button(footer,'OK',async()=>{
   if(!valid())return;
   if(app){
     const defaults={background:draft.background,grid:draft.grid,fonts:draft.fonts};
     const next=prefsSchema.parse({...prefs,defaults,language:lang.value,...await connection!()});
     await savePreferences(next,true);
     await finish({saved:true});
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
if(data.kind==='app'||data.kind==='desk')await settings();
else if(data.kind==='conflict')conflictDialog(data.conflict!);
else if(data.kind==='about')about();
else if(data.kind==='approval'){
 body.className='approval';
 const details=node('dl',body);
 node('dt',details,tr('AI名','AI name'));
 node('strong',node('dd',details),data.name||tr('名称未設定','Unnamed'));
 node('dt',details,tr('接続コード','Connection code'));
 node('dd',details,data.code).id='code';
 node('dt',details,tr('接続元','Source'));
 node('code',node('dd',details),[data.ip,data.tls?'TLS':'TCP',data.lan?'LAN':''].filter(Boolean).join(' · '));
 if(data.lan)node('p',body,tr('LANからの要求です。接続元を確認してください。','Check the source of this LAN request.'));
 if(data.previousCode){
   node('dt',details,tr('以前のコード','Previous code'));
   node('dd',details,data.previousCode);
   node('dt',details,tr('引き継ぐ机','Desks to restore'));
   node('dd',details,data.restoreDesks?.join(' / ')||tr('なし','None'));
 }
 node('div',footer,tr('AIが伝えたコードと照合してください。','Compare with the code from your AI.')).className='approval-hint';
 button(footer,tr('拒否','Reject'),()=>finish()).focus();
 button(footer,tr('許可','Allow'),()=>finish({allow:true}),true);
}else{
 const peers=data.agents??[];
 const rows=new Map<string,()=>void>();
 const empty=()=>node('p',body,tr('接続中のAIはありません。','No connected agents.'));
 if(!peers.length)empty();
 for(const peer of peers){
  const box=node('article',body);box.className='agent-box';
  const row=node('div',box);row.className='row';
  const identity=node('strong',row);
  node('bdi',identity,peer.name||tr('名称未設定','Unnamed'));
  identity.append(' ');
  node('code',identity,'['+peer.code+']');
  node('code',row,peer.ip+' · '+(peer.tls?'TLS':'TCP'));
  button(row,tr('切断','Disconnect'),async()=>{
   if(await ask(tr('このAIとの接続を切断しますか？','Disconnect this agent?')+' '+peer.code))await finish({disconnect:peer.code});
  });
  node('div',box,tr('割り当て先','Assigned desks')).className='assigned-title';
  const list=node('ul',box);
  for(const desk of peer.desks)node('li',list,desk);
  if(!peer.desks.length)node('li',list,tr('なし','None')).className='unassigned';
  rows.set(peer.code,()=>box.remove());
 }
 await native().event.listen<string>('agent-gone',({payload})=>{
   rows.get(payload)?.();
   if(rows.delete(payload)&&!rows.size)empty();
 });
 button(footer,t('desktop:close'),()=>finish(),true);
}

installContextMenu(report);
