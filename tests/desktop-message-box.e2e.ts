import {desktopProfile} from './desktop-profile';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {createServer} from 'node:net';import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';import {setTimeout as delay} from 'node:timers/promises';
const binary=process.env.TABLETOP_DESKTOP_BINARY;
test('native confirmation is application-modal, cancel-first and restores floating windows',{timeout:120000,skip:!binary},async()=>{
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
  const probe=(action?:string)=>js("return window.__TAURI__.core.invoke('desktop_message_box_probe',arguments[0]?{action:arguments[0]}:{});",[action??null]);
  async function opened(){await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.open);");return probe();}
  async function restored(){await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>!v.open&&v.peers.every(w=>w.enabled));");}
  await js("document.querySelector('[data-add=text]').click();const input=document.querySelector('[data-inline-text]');input.value='Unsaved native confirmation';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));return true;");
  await until("return document.querySelectorAll('#objects > [data-id]').length===1;");
  for(const role of ['tools','search']){await js("const s=document.querySelector('[data-panel-placement='+arguments[0]+']');s.value='float';s.dispatchEvent(new Event('change'));return true;",[role]);await at(role);await until("return document.body.dataset.panelReady==='true';");await at('main');}
  const before=await js("return {revision:document.querySelector('#revision').textContent,tabs:document.querySelectorAll('.desk-tab').length};");
  for(const action of ['default','escape','close']){
    await click('.desk-tab-close');const box=await opened();
    assert.equal(await js("return document.querySelector('#confirm-dialog');"),null,'No HTML dialog for a native confirmation');
    await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.active);");
    assert.equal(box.owner,'main');assert.equal(box.modal,true);assert.equal(box.parented,true);assert.equal(box.defaultCancel,true);
    assert.ok(box.peers.length===3&&box.peers.every((w:any)=>!w.enabled),'Main and both floats must be disabled');
    assert.equal(await js("return window.__TAURI__.core.invoke('desktop_modal_open',{language:'en'}).then(()=>false,()=>true);"),true,'Do not stack another application modal');
    if(action==='default'){
      await js("return window.__TAURI__.core.invoke('desktop_panel_close',{panel:'search',instance:arguments[0],force:false});",[await (async()=>{await at('search');const id=await js("return new URLSearchParams(location.search).get('instance');");await at('main');return id;})()]);
      await delay(100);assert.equal((await wd(`/session/${session}/window/handles`)).length,3,'OS close on a floating window is blocked during confirmation');

      await at('search');
      await js("return window.__TAURI__.event.listen('desktop-panel-state',e=>window.__nativeBoxPacket=e.payload).then(()=>window.__TAURI__.core.invoke('desktop_panel_hello',{panel:'search',instance:new URLSearchParams(location.search).get('instance')}));");await until("return !!window.__nativeBoxPacket;");
      await js("return window.__TAURI__.event.listen('desktop-panel-reply',e=>{if(e.payload.id==='modal-edit')window.__modalEdit=e.payload.result;}).then(()=>window.__TAURI__.core.invoke('desktop_panel_request',{request:{panel:'search',instance:window.__nativeBoxPacket.instance,id:'modal-edit',deadline:Date.now()+5000,stamp:window.__nativeBoxPacket.stamp,action:{kind:'tool',name:'undo'}}}));");await until("return window.__modalEdit?.ok===false;");
      assert.equal(await js("return window.__TAURI__.core.invoke('desktop_message_box_cancel',{id:arguments[0]}).then(()=>false,()=>true);",[box.id]),true,'A different window cannot cancel another owner confirmation');
      await at('main');
    }
    await probe(action);await restored();
    assert.deepEqual(await js("return {revision:document.querySelector('#revision').textContent,tabs:document.querySelectorAll('.desk-tab').length};"),before);
  }
  // Three-choice unsaved confirmation is also native; cancellation keeps the document.
  await js("const input=document.querySelector('#desk-file'),files=new DataTransfer();files.items.add(new File(['not parsed after cancel'],'cancelled.tabletop'));input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
  const three=await opened();assert.deepEqual(three.choices.map((c:any)=>c.value),['save','discard','cancel']);assert.equal(three.defaultCancel,true);
  await js("return window.__TAURI__.core.invoke('desktop_message_box_cancel',{id:arguments[0]});",[three.id]);await restored();
  assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),1);
  assert.equal(await js("return window.__TAURI__.core.invoke('desktop_message_box',{request:{id:'bad',title:'Test',message:'Bad',choices:[{value:'ok',label:'OK'}],cancel:'missing'}}).then(()=>false,()=>true);"),true);
  await restored();
  // Destruction of an owning window must never strand the rest of the app disabled.
  await at('search');const searchInstance=await js("const instance=new URLSearchParams(location.search).get('instance');void window.__TAURI__.core.invoke('desktop_message_box',{request:{id:'owner-destroy',title:'Owner destruction',message:'Cancel if the owner disappears',cancel:'cancel',choices:[{value:'cancel',label:'Cancel'}]}}).catch(()=>{});return instance;");
  await at('main');assert.equal((await opened()).owner.startsWith('panel-search-'),true);
  await js("return window.__TAURI__.core.invoke('desktop_panel_close',{panel:'search',instance:arguments[0],force:true});",[searchInstance]);await restored();
  assert.equal((await wd(`/session/${session}/window/handles`)).length,2);
  // Explicit native button activation performs the accepted operation once.
  await click('.desk-tab-close');await opened();await probe('discard');await restored();
  await until("return document.querySelectorAll('#objects > [data-id]').length===0;");
  console.log('Real GTK confirmations, default/Escape/close/cancel, app-wide modality and explicit discard: PASS');
 }catch(error){try{console.error('PANEL',await js("return {role:document.documentElement.dataset.panelWindow,status:document.querySelector('#floating-panel-status')?.textContent};"));await at('main');console.error('OWNER',await js("return document.querySelector('#message')?.textContent;"));}catch{}throw error;}finally{
  if(session){try{await wd(`/session/${session}/window`,{handle:main});if(haveBackup)await js("if(arguments[0]===null)localStorage.removeItem('tabletop.format-styles.v1');else localStorage.setItem('tabletop.format-styles.v1',arguments[0]);return true;",[formatBackup]);await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}}
  driver.kill();await Promise.race([once(driver,'exit'),delay(1000).then(()=>driver.kill('SIGKILL'))]);
  await writeFile('/tmp/v060-floating-webdriver.log',logs);
 }
});
