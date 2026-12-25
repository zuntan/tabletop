import {desktopProfile} from './desktop-profile';
import {chooseNative,filePositions} from './native-menu';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {createServer} from 'node:net';import {once} from 'node:events';
import {writeFile,readFile,mkdtemp,rm} from 'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';import{randomBytes}from'node:crypto';import{Desk}from'../src/model';import{encodeDeskFile,decodeDeskFile}from'../src/desk-file';import {setTimeout as delay} from 'node:timers/promises';
const binary=process.env.TABLETOP_DESKTOP_BINARY;
test('native file dialogs save, reopen and preserve data on cancellation and failure',{timeout:120000,skip:!binary},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'tabletop-native-files-'));const a=join(directory,'a.tabletop'),b=join(directory,'b.tabletop'),fixture=join(directory,'fixture.tabletop'),broken=join(directory,'broken.tabletop'),c=join(directory,'c.tabletop'),exit1=join(directory,'exit1.tabletop'),exit2=join(directory,'exit2.tabletop');
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as {port:number}).port;await new Promise<void>(resolve=>probe.close(()=>resolve()));
 const driver=spawn('WebKitWebDriver',['--host=127.0.0.1',`--port=${port}`],{env:{...process.env,...await desktopProfile()},stdio:['ignore','pipe','pipe']});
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
  async function titlePath(path:string){await until(`return document.querySelector("#desk-file-status").title===${JSON.stringify(path)};`);assert.equal(await js("return document.querySelector('#desk-file-status').title;"),path);assert.equal(await js("return document.querySelector('#desk-file-status').textContent;"),path);}
  async function add(text:string){const n=await js("return document.querySelectorAll('#objects > [data-id]').length;");await js("document.querySelector('[data-add=text]').click();const input=document.querySelector('[data-inline-text]');input.value=arguments[0];input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));return true;",[text]);await until(`return document.querySelectorAll('#objects > [data-id]').length===${n+1};`);}
  async function shortcut(key:string,shift=false){await js("document.activeElement?.blur();document.dispatchEvent(new KeyboardEvent('keydown',{key:arguments[0],ctrlKey:true,shiftKey:arguments[1],bubbles:true,cancelable:true}));return true;",[key,shift]);}
  const model=new Desk();const svg='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="blue"/><desc>'+randomBytes(1_100_000).toString('hex')+'</desc></svg>';
  model.replaceDocument({settings:model.settingsSnapshot(),objects:[{id:'fixture-text',type:'text',x:0,y:0,width:300,height:200,text:'Fixture text'},{id:'fixture-image',type:'image',x:400,y:0,width:200,height:200,src:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')},{id:'fixture-mermaid',type:'mermaid',x:0,y:300,width:300,height:200,text:'Diagram',mermaidSource:'flowchart LR\n A --> B'},{id:'fixture-wireloom',type:'wireloom',x:400,y:300,width:300,height:200,text:'Wireframe',wireloomSource:'window "Test":\n  button "OK"'}]});
  const archive=await encodeDeskFile(model);assert.ok(archive.length>1_000_000,'Exercise multiple file chunks');await writeFile(fixture,archive);await writeFile(b,'existing file');await writeFile(broken,'not a zip');
  assert.match(await js("return document.querySelector('#desk-file-status').textContent;"),/^\((未保存|Unsaved)\)$/);
  const linkChoice=(value:string)=>click(`#desk-link-menu [data-link-choice="${value}"]`);
  const cancelLink=()=>js("document.querySelector('[data-inline-url]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return true;");
  await click('#desk-link-options');await until("return document.querySelector('#desk-link-menu').matches(':popover-open');");
  await linkChoice('url');await until("return !!document.querySelector('[data-inline-url][type=url]');");await cancelLink();
  await click('#desk-link-options');await linkChoice('desk');await linkChoice('file');await choose();
  assert.equal(await dirty(),false,'Cancelling a link or the file picker leaves the desk clean');
  await add('First document');assert.equal(await dirty(),true);
  await menu('#save-desk');await choose();assert.equal(await dirty(),true);
  await menu('#save-desk');await choose(a);await saved();assert.equal((await decodeDeskFile(await readFile(a))).objects.length,1);await titlePath(a);
  const menuKey=(key:string)=>js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:arguments[0],bubbles:true,cancelable:true}));return true;",[key]);
  await click('#desk-link-options');await until("return document.activeElement.id==='desk-link-options';");
  await menuKey('Escape');
  assert.ok(await js("return !document.querySelector('#desk-link-menu').matches(':popover-open') && !!document.querySelector('#properties [name=text]');"),'Escape closes only the link menu');
  await menuKey('ArrowUp');await menuKey('ArrowRight');
  assert.equal(await js("return document.activeElement.dataset.linkChoice;"),'recent');
  assert.equal(await js("return document.querySelector('#desk-link-files [data-link-choice=recent]').title;"),a);
  await linkChoice('recent');await until("return !!document.querySelector('[data-inline-url][type=text]');");
  assert.equal(await js("return document.querySelector('[data-inline-url]').value;"),a);
  await cancelLink();
  // Save must commit the currently focused raw property draft, not the previous model value.
  await js("const input=document.querySelector('#properties [name=text]');input.focus();input.value='Saved focused draft';input.dispatchEvent(new Event('input',{bubbles:true}));document.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));return true;");
  await saved();assert.equal((await decodeDeskFile(await readFile(a))).objects[0].text,'Saved focused draft');
  await click('#desk-tab-new');await menu('#load-desk');await choose(a);await until("return document.querySelector('#message').classList.contains('error');");assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),0,'A file already open in another desk cannot be opened again');
  await add('Conflicting save');await menu('#save-desk-as');await choose(a);await confirm('confirm');await until("return document.querySelector('#message').classList.contains('error');");assert.equal((await decodeDeskFile(await readFile(a))).objects[0].text,'Saved focused draft','Saving over another open desk must not overwrite its file');
  await click('.desk-tab.active .desk-tab-close');await confirm('discard');await click('.desk-tab-select');
  await add('Second card');await shortcut('s');await saved();assert.equal((await decodeDeskFile(await readFile(a))).objects.length,2);assert.equal((await chooser()).open,false,'Save to known path does not open a chooser');
  await menu('#save-desk-as');await choose(b);await confirm('cancel');await titlePath(a);assert.equal((await readFile(b)).toString(),'existing file');
  await menu('#save-desk-as');await choose(b);await confirm('confirm');await saved();await titlePath(b);assert.equal((await decodeDeskFile(await readFile(b))).objects.length,2);
  // Preserve another editor's changes since our last save, including changes during confirmation.
  const conflict=async()=>{
   await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.open&&v.choices.some(c=>c.value==='saveAs'));");
   const box=await js("return window.__TAURI__.core.invoke('desktop_message_box_probe');");
   assert.equal(box.defaultCancel,true);
   assert.deepEqual(box.choices.map((c:{value:string})=>c.value),['overwrite','saveAs','cancel']);
  };
  await add('Local after other writer');
  await writeFile(b,'External change');
  await shortcut('s');await conflict();await confirm('cancel');
  assert.equal(await dirty(),true);assert.equal((await readFile(b)).toString(),'External change');
  await shortcut('s');await conflict();await confirm('saveAs');await choose();
  assert.equal(await dirty(),true);await titlePath(b);
  await shortcut('s');await conflict();
  await writeFile(b,'Second external change');
  await confirm('overwrite');
  await until("return document.querySelector('#message').classList.contains('error');");
  assert.equal((await readFile(b)).toString(),'Second external change');assert.equal(await dirty(),true);
  await shortcut('s');await conflict();await confirm('overwrite');await saved();
  assert.equal((await decodeDeskFile(await readFile(b))).objects.length,3);
  // An explicit overwrite records the new version and normal save works again.
  await js("document.querySelector('#message').textContent='';return true;");
  await shortcut('s');await until("return document.querySelector('#message').textContent.includes("+JSON.stringify(b)+");");
  await click('.desk-tab.active .desk-tab-close');
  await until("return document.querySelectorAll('#objects > [data-id]').length===0;");
  await shortcut('o');await choose(b);await titlePath(b);
  await add('After reopening');
  const external=await readFile(b),copy=join(directory,'copy.tabletop');
  await writeFile(b,'Changed since load');
  await click('.desk-tab.active .desk-tab-close');await confirm('save');await conflict();await confirm('cancel');
  assert.equal(await dirty(),true);await titlePath(b);
  await shortcut('s');await conflict();await confirm('saveAs');await choose(copy);await titlePath(copy);await saved();
  assert.equal((await decodeDeskFile(await readFile(copy))).objects.length,4);
  assert.equal((await readFile(b)).toString(),'Changed since load');
  await writeFile(b,external);
  await click('.desk-tab.active .desk-tab-close');
  await until("return document.querySelectorAll('#objects > [data-id]').length===0;");
  await shortcut('o');await choose(b);await titlePath(b);
  const tabCount=()=>js("return document.querySelectorAll('.desk-tab').length;");
  const activeId=()=>js("return document.querySelector('.desk-tab.active').dataset.sessionId;");
  const previous=await activeId();
  await shortcut('o');await choose(fixture);await until("return document.querySelectorAll('#objects > [data-id]').length===4;");await titlePath(fixture);await saved();
  assert.equal(await tabCount(),2);assert.notEqual(await activeId(),previous);
  await click('.desk-tab.active .desk-tab-close');await titlePath(b);
  assert.equal(await activeId(),previous);
  await click('#desk-tab-new');
  const empty=await activeId();
  await menu('#load-desk');await choose(fixture);await titlePath(fixture);
  assert.equal(await tabCount(),2);assert.equal(await activeId(),empty);
  await click('.desk-tab.active .desk-tab-close');await titlePath(b);
  await click('#desk-tab-new');
  const recentTarget=await activeId();
  await chooseNative(js,'#file-menu',2,0);await titlePath(fixture);
  assert.equal(await tabCount(),2);assert.equal(await activeId(),recentTarget);
  await js("document.querySelector('[data-session-id=\"'+arguments[0]+'\"] .desk-tab-close').click();return true;",[previous]);
  await until("return document.querySelectorAll('.desk-tab').length===1;");
  await js("document.querySelector('#message').textContent='';return true;");await shortcut('s');await until("return document.querySelector('#message').textContent.includes(arguments[0]);".replace('arguments[0]',JSON.stringify(fixture)));
  // Reading and writing the large embedded SVG and both diagram sources use the common archive format.
  let disk=await decodeDeskFile(await readFile(fixture));assert.equal(disk.objects.find(o=>o.id==='fixture-image')!.src,model.get('fixture-image').src);assert.equal(disk.objects.find(o=>o.id==='fixture-mermaid')!.mermaidSource,model.get('fixture-mermaid').mermaidSource);assert.equal(disk.objects.find(o=>o.id==='fixture-wireloom')!.wireloomSource,model.get('fixture-wireloom').wireloomSource);
  await add('Unsaved extra');const before=await js("return document.querySelector('#revision').textContent;");
  await shortcut('o');await choose(b);await titlePath(b);
  assert.equal(await tabCount(),2);
  await click('.desk-tab.active .desk-tab-close');await titlePath(fixture);
  assert.equal(await dirty(),true);
  assert.equal(await js("return document.querySelector('#revision').textContent;"),before);
  await menu('#load-desk');await choose(broken);await until("return document.querySelector('#message').classList.contains('error');");assert.equal(await js("return document.querySelector('#revision').textContent;"),before);assert.equal(await dirty(),true);await titlePath(fixture);
  await menu('#load-desk');await choose();assert.equal(await js("return document.querySelector('#revision').textContent;"),before);
  const first=await js("return document.querySelector('.desk-tab.active').dataset.sessionId;");await click('#desk-tab-new');await add('Background target stays active');const second=await js("return document.querySelector('.desk-tab.active').dataset.sessionId;");
  await js("document.querySelector('[data-session-id=\"'+arguments[0]+'\"] .desk-tab-close').click();return true;",[first]);await confirm('save');await until("return document.querySelectorAll('.desk-tab').length===1;");assert.equal(await js("return document.querySelector('.desk-tab.active').dataset.sessionId;"),second);assert.equal((await decodeDeskFile(await readFile(fixture))).objects.length,5);
  await click('.desk-tab-close');await confirm('save');await choose();assert.equal(await dirty(),true);assert.equal(await js("return document.querySelectorAll('.desk-tab').length;"),1);
  await click('.desk-tab-close');await confirm('save');await choose(c);await until("return document.querySelectorAll('#objects > [data-id]').length===0;");assert.equal((await decodeDeskFile(await readFile(c))).objects[0].text,'Background target stays active');
  await add('Exit first');await click('#desk-tab-new');await add('Exit second');
  await js("return window.__TAURI__.event.emit('desktop-close-requested');");await confirm('save');await choose(exit1);await choose();assert.equal(await js("return document.querySelectorAll('.desk-tab').length;"),2);assert.equal((await decodeDeskFile(await readFile(exit1))).objects.length,1);
  await js("return window.__TAURI__.event.emit('desktop-close-requested');");await confirm('save');await choose(exit2);
  const deadlineClose=Date.now()+10000;while(Date.now()<deadlineClose){try{if(!(await wd(`/session/${session}/window/handles`)).length)break;}catch{break;}await delay(30);}
  assert.equal((await decodeDeskFile(await readFile(exit2))).objects[0].text,'Exit second');
  console.log('Native save/open dialogs, atomic file roundtrip, chunks, cancellation, overwrite, failed load and save-before-close: PASS');
 }catch(error){console.error(error);try{console.error('PANEL',await js("return {role:document.documentElement.dataset.panelWindow,status:document.querySelector('#floating-panel-status')?.textContent};"));await at('main');console.error('OWNER',await js("return document.querySelector('#message')?.textContent;"));}catch{}throw error;}finally{
  if(session){try{await wd(`/session/${session}/window`,{handle:main});if(haveBackup)await js("if(arguments[0]===null)localStorage.removeItem('tabletop.format-styles.v1');else localStorage.setItem('tabletop.format-styles.v1',arguments[0]);return true;",[formatBackup]);await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}}
  driver.kill();await Promise.race([once(driver,'exit'),delay(1000).then(()=>driver.kill('SIGKILL'))]);
  await writeFile('/tmp/v060-native-files-webdriver.log',logs);await rm(directory,{recursive:true,force:true});
 }
});
