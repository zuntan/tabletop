import {test} from 'node:test';import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {createServer} from 'node:net';import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';import {setTimeout as delay} from 'node:timers/promises';
const binary=process.env.TABLETOP_DESKTOP_BINARY;
test('panel groups combine as compact tabs and detach without changing the document',{timeout:120000,skip:!binary},async()=>{
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as {port:number}).port;await new Promise<void>(resolve=>probe.close(()=>resolve()));
 const driver=spawn('WebKitWebDriver',['--host=127.0.0.1',`--port=${port}`],{env:{...process.env,TAURI_WEBVIEW_AUTOMATION:'true'},stdio:['ignore','pipe','pipe']});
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
  const dockTabs=await js("return [...document.querySelectorAll('.desktop-dock-right .desktop-panel-tabs button')].map(b=>b.dataset.panelTab);");
  assert.deepEqual(dockTabs,['inspector:properties','inspector:objects','inspector:history','alignment','search']);
  await click('.desktop-dock-right .desktop-panel-options');
  await until("return document.querySelector('#desktop-panels-menu').matches(':popover-open');");
  assert.deepEqual(await js("return [...document.querySelectorAll('#desktop-panels-menu > [data-menu-group]')].map(b=>b.dataset.menuGroup);"),['inspector','alignment','search'],'Tools are configured in their own toolbar');
  const menuPosition=await js("const r=document.querySelector('[data-menu-group=alignment]').getBoundingClientRect();return{x:(r.x+r.width/2)*devicePixelRatio,y:(r.y+r.height/2)*devicePixelRatio};");
  await wd(`/session/${session}/actions`,{actions:[{type:'pointer',id:'cascade-pointer',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',origin:'viewport',x:Math.round(menuPosition.x),y:Math.round(menuPosition.y)}]}]});
  await until("return document.querySelector('[data-submenu=alignment]').hidden===false;");
  assert.ok(await js("const r=document.querySelector('[data-submenu=alignment]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;"),'The cascade stays inside the window');
  await js("const b=document.querySelector('[data-menu-group=alignment]');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));return true;");
  assert.equal(await js("return document.activeElement.dataset.menuAction;"),'left');
  await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));return true;");
  assert.equal(await js("return document.activeElement.dataset.menuGroup;"),'alignment');
  await click('[data-menu-group=alignment]');
  await click('[data-menu-panel=alignment][data-menu-action=left]');
  assert.equal(await js("return document.querySelector('[data-panel=alignment]').dataset.edge;"),'left');
  await click('.desktop-dock-right .desktop-panel-options');
  assert.deepEqual(await js("return [...document.querySelectorAll('#desktop-panels-menu > [data-menu-group]')].map(b=>b.dataset.menuGroup);"),['inspector','search'],'Right menu lists only panels on the right');
  await js("document.querySelector('#desktop-panels-menu').hidePopover();return true;");
  await click('.desktop-dock-left .desktop-panel-options');
  assert.deepEqual(await js("return [...document.querySelectorAll('#desktop-panels-menu > [data-menu-group]')].map(b=>b.dataset.menuGroup);"),['alignment'],'Left menu lists only panels on the left');
  await click('[data-menu-group=alignment]');await click('[data-menu-panel=alignment][data-menu-action=right]');

  assert.equal(await js("return document.querySelector('#desktop-panels');"),null,'Standalone panel manager is removed');
  const visibilityRevision=await js("return document.querySelector('#revision').textContent;");
  async function restorePanel(id:string){
    await click('#desk-menu');await click('#desktop-show-panels');
    assert.equal(await js("return document.querySelectorAll('[data-show-panel]').length;"),5,'Tools and map are included in Show panels');
    assert.equal(await js("return document.querySelector('[data-show-panel='+arguments[0]+']').disabled;",[id]),false);
    await click(`[data-show-panel=${id}]`);
    await until(`return document.querySelector('[data-show-panel=${id}]').disabled;`);
    await js("document.querySelector('#desk-menu-panel').hidePopover();return true;");
  }
  for(const id of ['tools','inspector','alignment','search']){
    if(id==='tools'){await click('#desktop-tools-placement');await click('[data-tool-placement=hide]');}
    else{await click('.desktop-dock-right .desktop-panel-options');await click(`[data-menu-group=${id}]`);await click(`[data-menu-panel=${id}][data-menu-action=hide]`);}
    assert.equal(await js("return document.querySelector('[data-panel='+arguments[0]+']').hidden;",[id]),true);
    if(id==='search'){
      await click('#desk-tab-new');assert.equal(await js("return document.querySelector('[data-panel=search]').hidden;"),true,'Visibility is shared between desk tabs');
      await click('.desk-tab-select');
    }
    await restorePanel(id);
    assert.equal(await js("return document.querySelector('[data-panel='+arguments[0]+']').hidden;",[id]),false);
  }
  assert.equal(await js("return document.querySelector('#revision').textContent;"),visibilityRevision,'Visibility does not edit the desk');
  await click('.desktop-dock-right [data-panel-tab=alignment]');
  assert.ok(await js("const stack=document.querySelector('.desktop-dock-right .desktop-panel-stack'),panel=stack.querySelector('[data-panel=alignment]');return panel.getBoundingClientRect().height>stack.getBoundingClientRect().height-40;"),'An active panel uses the full group height');
  assert.equal(await js("return document.querySelectorAll('.desktop-panel-tabs .close,.desktop-panel-tabs [data-close]').length;"),0);
  await js("document.querySelector('[data-add=text]').click();const input=document.querySelector('[data-inline-text]');input.value='Group check';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));return true;");
  await until("return document.querySelectorAll('#objects > [data-id]').length===1;");
  await js("const s=document.querySelector('[data-panel=inspector] [data-panel-placement=inspector]');s.value='float';s.dispatchEvent(new Event('change'));return true;");
  async function groupReady(count:number){const deadline=Date.now()+15000;while(Date.now()<deadline){try{await at('inspector');if(await js(`return document.querySelectorAll('.floating-panel-root[data-panel-ready=true]').length===${count};`))return;}catch{}await delay(50);}throw Error('Grouped window not ready');}
  await groupReady(1);await click('[data-panel-tab=\"inspector:history\"]');await delay(150);assert.equal(await js("return document.querySelector('[data-panel-tab=\"inspector:history\"]').getAttribute('aria-selected');"),'true','History selection remains synchronized with the owner');await click('[data-panel-tab=\"inspector:properties\"]');await delay(150);await click('#floating-panel-placement');await click('[data-group-choice=alignment]');await groupReady(2);
  assert.equal((await wd(`/session/${session}/window/handles`)).length,2);
  assert.equal(await js("return document.querySelectorAll('#app > .desktop-panel-group-heading > .desktop-panel-tabs button').length;"),4);
  await click('#app > .desktop-panel-group-heading > .desktop-panel-tabs [data-panel-tab=alignment]');
  assert.equal(await js("return document.querySelector('[data-panel-role=alignment]').hidden;"),false);
  assert.equal(await js("return document.querySelector('[data-panel-role=inspector]').hidden;"),true);
  await click('#app > .desktop-panel-group-heading > #floating-panel-placement');await click('[data-panel-role=alignment] [data-group-choice=search]');await groupReady(3);
  assert.equal(await js("return document.querySelectorAll('#app > .desktop-panel-group-heading > .desktop-panel-tabs button').length;"),5);
  const nativeTitle=await js("const p=new URLSearchParams(location.search);return window.__TAURI__.core.invoke('desktop_panel_hello',{panel:p.get('panel'),instance:p.get('instance')}).then(info=>info.title);");
  assert.equal(nativeTitle,await js("return document.documentElement.lang==='ja'?'パネル':'Panels';"));
  await writeFile('/tmp/v060-panel-groups.png',Buffer.from(await wd(`/session/${session}/screenshot`),'base64')); 
  await click('#app > .desktop-panel-group-heading > .desktop-panel-tabs [data-panel-tab=search]');
  await js("const input=document.querySelector('[data-panel-role=search] #text-list-query');input.value='Group';document.querySelector('[data-panel-role=search] form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true;");
  await until("return document.querySelectorAll('[data-panel-role=search] .text-list-row').length===1;");
  await click('#app > .desktop-panel-group-heading > .desktop-panel-tabs [data-panel-tab=\"inspector:properties\"]');
  await js("const input=document.querySelector('#properties [name=width]');input.value='333';input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
  await until("return document.querySelector('#properties [name=width]').value==='333';");
  await js("const input=document.querySelector('#properties [name=width]');input.focus();input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));return true;");
  await click('#app > .desktop-panel-group-heading > .desktop-panel-tabs [data-panel-tab=search]');await delay(80);
  assert.equal(await js("return document.querySelector('[data-panel-role=search]').hidden;"),true,'Invalid input must keep the current panel visible');
  await js("const input=document.querySelector('#properties [name=width]');input.value='333';input.dispatchEvent(new Event('change',{bubbles:true}));input.blur();return true;");
  await until("return document.querySelector('[data-panel-role=inspector] #floating-panel-body').getAttribute('aria-busy')==='false';");

  await click('#app > .desktop-panel-group-heading > .desktop-panel-tabs [data-panel-tab=search]');await click('#app > .desktop-panel-group-heading > #floating-panel-placement');await click('[data-panel-role=search] [data-group-choice=detach]');await groupReady(2);
  assert.equal((await wd(`/session/${session}/window/handles`)).length,3,'Detaching keeps the other two groups in one window');
  await at('search');await until("return document.querySelectorAll('.text-list-row').length===1;");
  await click('#floating-panel-placement');await click('[data-dock-edge=right]');
  // Hide one member of a combined window without hiding its sibling.
  await at('inspector');await click('#app > .desktop-panel-group-heading > .desktop-panel-tabs [data-panel-tab=alignment]');
  await click('#app > .desktop-panel-group-heading > #floating-panel-placement');await click('[data-panel-role=alignment] [data-panel-hide]');
  await at('main');await until("return document.querySelector('[data-panel=alignment]').hidden&&document.querySelector('[data-panel-placement=alignment]').value!=='float';");
  await at('inspector');await until("return document.querySelectorAll('.floating-panel-root[data-panel-ready=true]').length===1;");
  await at('main');await restorePanel('alignment');await at('alignment');await until("return document.body.dataset.panelReady==='true';");
  await click('#floating-panel-placement');await click('[data-dock-edge=right]');await at('main');
  await at('inspector');const instance=await js("return new URLSearchParams(location.search).get('instance');");
  await at('main');await js("return window.__TAURI__.core.invoke('desktop_panel_close',{panel:'inspector',instance:arguments[0],force:false}).then(()=>true);",[instance]);
  await until("return document.querySelector('[data-panel=inspector]').hidden===false&&document.querySelector('[data-panel=alignment]').hidden===false;");
  assert.equal((await wd(`/session/${session}/window/handles`)).length,1);
  assert.equal(await js("return document.querySelector('#properties [name=width]').value;"),'333');
  assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),1);
  // Hide/reopen a floating Tools window and retain its floating placement.
  await click('#desktop-tools-placement');await click('[data-tool-placement=float]');await at('tools');
  await until("return document.body.dataset.panelReady==='true';");
  await click('#floating-panel-placement');await click('[data-panel-hide]');await at('main');
  await until("return document.querySelector('[data-panel=tools]').hidden&&document.querySelector('[data-panel-placement=tools]').value!=='float';");
  await restorePanel('tools');await at('tools');await until("return document.body.dataset.panelReady==='true';");
  await click('#floating-panel-placement');await click('[data-dock-edge=top]');await at('main');
  await until("return document.querySelector('[data-panel=tools]').hidden===false;");
  console.log('Dock and floating tab groups, full height, editing, search, detach and native close: PASS');

 }catch(error){try{console.error('PANEL',await js("return {role:document.documentElement.dataset.panelWindow,status:document.querySelector('#floating-panel-status')?.textContent};"));await at('main');console.error('OWNER',await js("return document.querySelector('#message')?.textContent;"));}catch{}throw error;}finally{
  if(session){try{await wd(`/session/${session}/window`,{handle:main});if(haveBackup)await js("if(arguments[0]===null)localStorage.removeItem('tabletop.format-styles.v1');else localStorage.setItem('tabletop.format-styles.v1',arguments[0]);return true;",[formatBackup]);await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}}
  driver.kill();await Promise.race([once(driver,'exit'),delay(1000).then(()=>driver.kill('SIGKILL'))]);
  await writeFile('/tmp/v060-floating-webdriver.log',logs);
 }
});
