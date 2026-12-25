import {desktopProfile} from './desktop-profile';
import {chooseNative,filePositions} from './native-menu';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {createServer} from 'node:net';import {once} from 'node:events';
import {writeFile,readFile,mkdtemp,rm,mkdir,chmod} from 'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';import {setTimeout as delay} from 'node:timers/promises';
const binary=process.env.TABLETOP_DESKTOP_BINARY;
test('independent export previews preserve snapshots, copy images and save original formats',{timeout:120000,skip:!binary},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'tabletop-preview-test-'));const bin=join(directory,'bin'),opened=join(directory,'opened');await mkdir(bin);await writeFile(join(bin,'xdg-open'),`#!/bin/sh\nprintf '%s' "$1" > "$TABLETOP_PREVIEW_OPEN_LOG"\nsleep 3\nexit 1\n`);await chmod(join(bin,'xdg-open'),0o755);
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as {port:number}).port;await new Promise<void>(resolve=>probe.close(()=>resolve()));
 const driver=spawn('WebKitWebDriver',['--host=127.0.0.1',`--port=${port}`],{env:{...process.env,...await desktopProfile(),PATH:bin+':'+process.env.PATH,TABLETOP_PREVIEW_OPEN_LOG:opened},stdio:['ignore','pipe','pipe']});
 let logs='',session='',main='',formatBackup:string|null=null,haveBackup=false;driver.stdout.on('data',data=>logs+=data);driver.stderr.on('data',data=>logs+=data);
 async function wd(path:string,body?:unknown,method=body===undefined?'GET':'POST'):Promise<any>{const response=await fetch(`http://127.0.0.1:${port}${path}`,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const result=await response.json();if(!response.ok||result.value?.error)throw Error(JSON.stringify(result.value));return result.value;}
 const js=(script:string,args:unknown[]=[])=>wd(`/session/${session}/execute/sync`,{script,args});
 async function until(script:string){let last:unknown;const deadline=Date.now()+10000;while(Date.now()<deadline){last=await js(script);if(last)return;await delay(30);}throw Error(`State timeout: ${script}; ${last}; ${JSON.stringify(await js("return {role:document.documentElement.dataset.panelWindow,status:document.querySelector('#floating-panel-status')?.textContent,body:document.body.textContent.slice(-500)};"))}`);}
 async function at(role:string){const deadline=Date.now()+10000;while(Date.now()<deadline){const handles:string[]=await wd(`/session/${session}/window/handles`);for(const handle of handles){try{await wd(`/session/${session}/window`,{handle});if(await js(`return ${role==='main'?"!!document.querySelector('#workspace #canvas')":`document.documentElement.dataset.panelWindow===${JSON.stringify(role)}`};`))return handle;}catch{}}await delay(40);}throw Error('Window not found: '+role);}

 const click=(selector:string)=>js('document.querySelector(arguments[0]).click();return true;',[selector]);
 try{
  const deadline=Date.now()+5000;while(true){try{await wd('/status');break;}catch(error){if(Date.now()>deadline)throw error;await delay(40);}}
  session=(await wd('/session',{capabilities:{alwaysMatch:{'webkitgtk:browserOptions':{binary}}}})).sessionId;
  await until("return document.querySelector('#connection')?.getAttribute('data-i18n')==='files:desktopReady';");main=await wd(`/session/${session}/window`);formatBackup=await js("return localStorage.getItem('tabletop.format-styles.v1');");haveBackup=true;
  const chooser=(action?:string,path?:string)=>js("return window.__TAURI__.core.invoke('desktop_file_dialog_probe',{action:arguments[0]??null,path:arguments[1]??null});",[action??null,path??null]);
  async function choose(path?:string){await until("return window.__TAURI__.core.invoke('desktop_file_dialog_probe').then(v=>v.open);");const info=await chooser();assert.equal(info.modal,true);assert.ok(info.peers.every((p:any)=>!p.enabled));if(!path){await chooser('cancel');await until("return window.__TAURI__.core.invoke('desktop_file_dialog_probe').then(v=>!v.open);");return;}await chooser(undefined,path);await until(`return window.__TAURI__.core.invoke('desktop_file_dialog_probe').then(v=>v.path===${JSON.stringify(path)});`);await chooser('accept');await until("return window.__TAURI__.core.invoke('desktop_file_dialog_probe').then(v=>!v.open);");}
  async function confirm(action:string){await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.open);");await js("return window.__TAURI__.core.invoke('desktop_message_box_probe',{action:arguments[0]});",[action]);}
  async function menu(id:string){await chooseNative(js,'#file-menu',filePositions[id]);}
  const dirty=()=>js("return document.querySelector('.desk-tab.active .desk-tab-select').textContent.startsWith('● ');");
  async function saved(){await until("return !document.querySelector('.desk-tab.active .desk-tab-select').textContent.startsWith('● ');");}
  async function add(text:string){const n=await js("return document.querySelectorAll('#objects > [data-id]').length;");await js("document.querySelector('[data-add=text]').click();const input=document.querySelector('[data-inline-text]');input.value=arguments[0];input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));return true;",[text]);await until(`return document.querySelectorAll('#objects > [data-id]').length===${n+1};`);}


  const previewHandles:string[]=[];
  async function exportPreview(format:'png'|'pdf'){
    await wd(`/session/${session}/window`,{handle:main});await menu(format==='png'?'#open-desk-png':'#open-desk-pdf');
    const deadline=Date.now()+20000;while(Date.now()<deadline){const handles:string[]=await wd(`/session/${session}/window/handles`);for(const h of handles){if(h===main||previewHandles.includes(h))continue;await wd(`/session/${session}/window`,{handle:h});if(await js("return !!document.querySelector('#preview-image');")){await until("return document.body.dataset.previewReady==='true';");previewHandles.push(h);return h;}}await delay(30);}throw Error('Preview did not open');
  }
  await add('Snapshot first');const initial=await js("return {revision:document.querySelector('#revision').textContent,tabs:document.querySelectorAll('.desk-tab').length,file:document.querySelector('#desk-file-status').textContent};");
  const pngHandle=await exportPreview('png');assert.ok((await js('return document.title;')).includes('PNG'));
  const image=await js("return {src:document.querySelector('#preview-image').src,width:document.querySelector('#preview-image').naturalWidth,height:document.querySelector('#preview-image').naturalHeight};");assert.ok(image.width>0&&image.height>0);
  assert.equal(await js("return window.__TAURI__.event.emit('review-probe',{}).then(()=>false,()=>true);"),true,'Preview cannot broadcast to other windows');
  assert.equal(await js("return window.__TAURI__.core.invoke('desktop_preview_read',{offset:1}).then(()=>false,()=>true);"),true);
  assert.equal(await js("return window.__TAURI__.core.invoke('desktop_file_io',{operation:{action:'beginRead',path:'/etc/passwd'}}).then(()=>false,()=>true);"),true);
  // Exercise the real image clipboard; preserve and restore supported prior clipboard contents.
  async function trustedClick(selector:string){await js("document.querySelector(arguments[0]).focus();return true;",[selector]);await wd(`/session/${session}/actions`,{actions:[{id:'preview-keyboard',type:'key',actions:[{type:'keyDown',value:'\uE007'},{type:'keyUp',value:'\uE007'}]}]});await wd(`/session/${session}/actions`,undefined,'DELETE');}
  await js("const button=document.createElement('button');button.id='clipboard-test';button.textContent='Clipboard';button.style.cssText='position:fixed;left:0;top:0;width:200px;height:100px;z-index:1000';button.onclick=()=>{navigator.clipboard.read().then(async items=>{window.__oldClipboard=await Promise.all(items.map(async item=>new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type=>[type,await item.getType(type)]))))));window.__clipboardBackup=true;}).catch(e=>window.__clipboardBackup=String(e));};document.body.append(button);return true;");
  await trustedClick('#clipboard-test');await until('return !!window.__clipboardBackup;');assert.equal(await js('return window.__clipboardBackup;'),true);
  await js("document.querySelector('#clipboard-test').remove();return true;");await trustedClick('#preview-copy');await until("return /コピー|Image copied/.test(document.querySelector('#preview-status').textContent);");
  await js("const button=document.createElement('button');button.id='clipboard-test';button.textContent='Restore';button.style.cssText='position:fixed;left:0;top:0;width:200px;height:100px;z-index:1000';button.onclick=()=>{navigator.clipboard.read().then(async items=>{window.__copiedImage=items.some(i=>i.types.includes('image/png'));if(window.__oldClipboard.length)await navigator.clipboard.write(window.__oldClipboard);window.__clipboardRestored=true;}).catch(e=>window.__clipboardRestored=String(e));};document.body.append(button);return true;");
  await trustedClick('#clipboard-test');await until('return !!window.__clipboardRestored;');assert.equal(await js('return window.__copiedImage;'),true);assert.equal(await js('return window.__clipboardRestored;'),true);await js("document.querySelector('#clipboard-test').remove();return true;");
  await click('#preview-actual');assert.equal(await js("return document.querySelector('#preview-zoom').textContent;"),'100%');await click('#preview-minus');assert.equal(await js("return document.querySelector('#preview-zoom').textContent;"),'83%');await click('#preview-fit');
  // Update labels in an open preview without recreating its image or zoom.
  const initialLanguage=await js('return document.documentElement.lang;');
  const imageView=()=>js("return [document.querySelector('#preview-image').src,document.querySelector('#preview-zoom').textContent];");
  const beforeLanguage=await imageView();
  for(const language of [initialLanguage==='ja'?'en':'ja',initialLanguage]){
   await wd(`/session/${session}/window`,{handle:main});
   await js("return window.__TAURI__.core.invoke('desktop_config_change',{change:{kind:'settings',initialize:false,patch:{language:arguments[0]}}});",[language]);
   await wd(`/session/${session}/window`,{handle:pngHandle});
   await until(`return document.documentElement.lang===${JSON.stringify(language)};`);
   const label=language==='ja'?'画像をコピー':'Copy image';
   assert.deepEqual(await js("const b=document.querySelector('#preview-copy');return [b.title,b.getAttribute('aria-label')];"),[label,label]);
   assert.deepEqual(await imageView(),beforeLanguage);
  }
  const png=join(directory,'snapshot.png');await click('#preview-save');await wd(`/session/${session}/window`,{handle:main});await choose(png);await wd(`/session/${session}/window`,{handle:pngHandle});await until("return document.querySelector('#preview-status').textContent.includes('snapshot.png');");assert.equal((await readFile(png)).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const original=await readFile(png);await click('#preview-save');await wd(`/session/${session}/window`,{handle:main});await choose(png);await confirm('cancel');assert.deepEqual(await readFile(png),original);
  await wd(`/session/${session}/window`,{handle:pngHandle});await click('#preview-save');await wd(`/session/${session}/window`,{handle:main});await choose();await wd(`/session/${session}/window`,{handle:pngHandle});
  const launchStart=Date.now();await click('#preview-external');await until("return !document.querySelector('#preview-external').disabled&&/依頼しました|Requested opening/.test(document.querySelector('#preview-status').textContent);");assert.ok(Date.now()-launchStart<2500,'A running external viewer must not block preview controls');let temporary='';for(let i=0;i<100&&!temporary;i++){try{temporary=(await readFile(opened)).toString();}catch{await delay(10);}}assert.deepEqual(await readFile(temporary),original);
  await until("return document.querySelector('#preview-status').classList.contains('error');");await delay(3100);assert.equal(await js("return document.querySelector('#preview-status').classList.contains('error');"),true,'Late launch failure must remain visible');
  await wd(`/session/${session}/window`,{handle:main});assert.deepEqual(await js("return {revision:document.querySelector('#revision').textContent,tabs:document.querySelectorAll('.desk-tab').length,file:document.querySelector('#desk-file-status').textContent};"),initial);
  await click('#desk-tab-new');await add('Snapshot second');const pdfHandle=await exportPreview('pdf');assert.ok((await js('return document.title;')).includes('PDF'));const pdf=join(directory,'snapshot.pdf');await click('#preview-save');await wd(`/session/${session}/window`,{handle:main});await choose(pdf);await wd(`/session/${session}/window`,{handle:pdfHandle});await until("return document.querySelector('#preview-status').textContent.includes('snapshot.pdf');");assert.equal((await readFile(pdf)).subarray(0,5).toString(),'%PDF-');
  // Native save approval is tied to the selecting window, exact destination and one use.
  await wd(`/session/${session}/window`,{handle:pngHandle});
  assert.equal(await js("return window.__TAURI__.core.invoke('desktop_preview_save',{path:arguments[0],overwrite:true}).then(()=>false,()=>true);",[png]),true,'A renderer cannot nominate a destination directly');
  await js("window.__saveGrant=null;window.__TAURI__.core.invoke('desktop_file_choose',{request:{id:'grant-test',kind:'save',title:'Grant check',suggested:'grant.png',extension:'png',accept:'Save',cancel:'Cancel'}}).then(v=>window.__saveGrant=v);return true;");
  await wd(`/session/${session}/window`,{handle:main});const granted=join(directory,'granted.png');await choose(granted);await wd(`/session/${session}/window`,{handle:pngHandle});await until('return !!window.__saveGrant;');const grant=await js('return window.__saveGrant.grant;');
  await wd(`/session/${session}/window`,{handle:pdfHandle});assert.equal(await js("return window.__TAURI__.core.invoke('desktop_preview_save',{grant:arguments[0]}).then(()=>false,()=>true);",[grant]),true,'Another preview cannot consume the approval');
  await wd(`/session/${session}/window`,{handle:pngHandle});assert.equal(await js("return window.__TAURI__.core.invoke('desktop_preview_save',{grant:arguments[0]});",[grant]),granted);assert.deepEqual(await readFile(granted),original);
  assert.equal(await js("return window.__TAURI__.core.invoke('desktop_preview_save',{grant:arguments[0]}).then(()=>false,()=>true);",[grant]),true,'Approval cannot be reused');
  await wd(`/session/${session}/window`,{handle:pdfHandle});
  const third=await exportPreview('pdf');assert.notEqual(third,pdfHandle);
  await wd(`/session/${session}/window`,{handle:main});await click('.desk-tab.active .desk-tab-close');await confirm('discard');await until("return document.querySelectorAll('.desk-tab').length===1;");
  await wd(`/session/${session}/window`,{handle:pngHandle});assert.deepEqual(await js("return {src:document.querySelector('#preview-image').src,width:document.querySelector('#preview-image').naturalWidth,height:document.querySelector('#preview-image').naturalHeight};"),image);
  for(const handle of previewHandles){await wd(`/session/${session}/window`,{handle});await js("setTimeout(()=>void window.__TAURI__.core.invoke('desktop_preview_close'),50);return true;");const deadline=Date.now()+5000;while((await wd(`/session/${session}/window/handles`)).includes(handle)){if(Date.now()>deadline)throw Error('Preview did not close');await delay(30);}}
  await wd(`/session/${session}/window`,{handle:main});await until("return window.__TAURI__.core.invoke('desktop_preview_read',{offset:0}).then(()=>false,()=>true);");
  console.log('Independent PNG/PDF snapshots, native save/cancel, clipboard, zoom, desk close and external viewer handoff: PASS');
 }catch(error){console.error(error);try{console.error('PANEL',await js("return {role:document.documentElement.dataset.panelWindow,status:document.querySelector('#floating-panel-status')?.textContent};"));await at('main');console.error('OWNER',await js("return document.querySelector('#message')?.textContent;"));}catch{}throw error;}finally{
  if(session){try{await wd(`/session/${session}/window`,{handle:main});if(haveBackup)await js("if(arguments[0]===null)localStorage.removeItem('tabletop.format-styles.v1');else localStorage.setItem('tabletop.format-styles.v1',arguments[0]);return true;",[formatBackup]);await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}}
  driver.kill();await Promise.race([once(driver,'exit'),delay(1000).then(()=>driver.kill('SIGKILL'))]);
  await writeFile('/tmp/v060-preview-webdriver.log',logs);await rm(directory,{recursive:true,force:true});
 }
});
