import {desktopProfile} from './desktop-profile';
import {chooseNative} from './native-menu';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {createServer} from 'node:net';import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';import {setTimeout as delay} from 'node:timers/promises';
const binary=process.env.TABLETOP_DESKTOP_BINARY;
test('overview switches corners, floats, follows the owner and restores after hiding',{timeout:120000,skip:!binary},async()=>{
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
  async function place(value:string,keyboard=false){
   if(keyboard){
    await js("document.querySelector('#overview-placement').focus();return true;");
    await wd(`/session/${session}/actions`,{actions:[{type:'key',id:'overview-keyboard',actions:[{type:'keyDown',value:'\uE00D'},{type:'keyUp',value:'\uE00D'}]}]});
    await wd(`/session/${session}/actions`,undefined,'DELETE');
   }else await click('#overview-placement');
   await until("return document.querySelector('#overview-placement-menu').matches(':popover-open');");assert.deepEqual(await js("return [...document.querySelectorAll('#overview-placement-menu [data-tool-placement]')].map(b=>b.dataset.toolPlacement);"),['top-left','bottom-right','float','hidden']);await click(`[data-tool-placement=${value}]`);}
  async function dragMap(){const p=await js("const m=document.querySelector('#overview-map'),p=new DOMPoint(82,56).matrixTransform(m.getScreenCTM());return{x:p.x*devicePixelRatio,y:p.y*devicePixelRatio,dx:20*devicePixelRatio,dy:10*devicePixelRatio};");await wd(`/session/${session}/actions`,{actions:[{type:'pointer',id:'map-drag',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',origin:'viewport',x:Math.round(p.x),y:Math.round(p.y)},{type:'pointerDown',button:0},{type:'pointerMove',origin:'viewport',duration:200,x:Math.round(p.x+p.dx),y:Math.round(p.y+p.dy)},{type:'pointerUp',button:0}]}]});await wd(`/session/${session}/actions`,undefined,'DELETE');}
  const revision=await js("return document.querySelector('#revision').textContent;");
  await place('top-left',true);await until("return !document.querySelector('#overview-panel').hidden;");
  assert.equal(await js("return document.querySelector('#desk-overview').dataset.corner;"),'top-left');
  await place('bottom-right');
  assert.equal(await js("return document.querySelector('#desk-overview').dataset.corner;"),'bottom-right');
  assert.ok(await js("const c=document.querySelector('#desk-overview').getBoundingClientRect(),w=document.querySelector('#workspace').getBoundingClientRect();return Math.abs(w.right-c.right-8)<2&&Math.abs(w.bottom-c.bottom-8)<2;"));
  const dockCamera=await js("return {transform:document.querySelector('#viewport').getAttribute('transform'),zoom:document.querySelector('#zoom-reset').textContent};");
  await dragMap();await until(`return document.querySelector('#viewport').getAttribute('transform')!==${JSON.stringify(dockCamera.transform)};`);
  assert.equal(await js("return document.querySelector('#zoom-reset').textContent;"),dockCamera.zoom);
  await place('hidden');await until("return document.querySelector('#overview-panel').hidden;");
  assert.ok(await js("return document.querySelector('#overview-toggle').getBoundingClientRect().width>0;"),'Map icon remains available');
  await click('#overview-toggle');await until("return !document.querySelector('#overview-panel').hidden;");
  assert.equal(await js("return document.querySelector('#revision').textContent;"),revision,'Map placement does not change the document');
  await js("document.querySelector('[data-add=text]').click();const input=document.querySelector('[data-inline-text]');input.value='Map test';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));return true;");
  await place('float');await at('overview');await until("return document.body.dataset.panelReady==='true';");
  assert.equal((await wd(`/session/${session}/window/handles`)).length,2);
  assert.equal(await js("return document.querySelectorAll('#overview-map rect').length;"),2);
  assert.equal(await js("return getComputedStyle(document.querySelector('[data-overview-all]')).display==='none';"),false);
  await at('main');const floatCamera=await js("return {transform:document.querySelector('#viewport').getAttribute('transform'),zoom:document.querySelector('#zoom-reset').textContent,revision:document.querySelector('#revision').textContent};");
  const expanded=()=>js("return document.querySelector('#overview-toggle').getAttribute('aria-expanded');");
  assert.equal(await expanded(),'true','floating map is open, although the embedded panel is hidden');
  await at('overview');await dragMap();await delay(200);await at('main');
  await until(`return document.querySelector('#viewport').getAttribute('transform')!==${JSON.stringify(floatCamera.transform)};`);
  assert.equal(await js("return document.querySelector('#zoom-reset').textContent;"),floatCamera.zoom);assert.equal(await js("return document.querySelector('#revision').textContent;"),floatCamera.revision);
  assert.equal(await expanded(),'true','camera changes must not collapse the floating map indicator');
  await at('overview');
  const before=await js("return document.querySelector('[data-overview-all]').getAttribute('width');");
  await js("return window.__TAURI__.event.listen('desktop-panel-state',e=>window.__lastMapContext=e.payload.context).then(()=>true);");
  await at('main');await click('#zoom-in');await delay(500);await at('overview');
  await until(`return document.querySelector('[data-overview-all]').getAttribute('width')!==${JSON.stringify(before)};`);
  const previousContext=await js("return window.__lastMapContext;");
  await at('main');await click('#desk-tab-new');const newDeskCamera=await js("return document.querySelector('#viewport').getAttribute('transform');");await at('overview');await until("return getComputedStyle(document.querySelector('[data-overview-all]')).display==='none';");
  await js("return window.__TAURI__.event.listen('desktop-panel-reply',e=>{if(e.payload.id==='stale-map-drag')window.__staleMapReply=e.payload.result;}).then(()=>window.__TAURI__.core.invoke('desktop_panel_request',{request:{panel:'overview',instance:new URLSearchParams(location.search).get('instance'),id:'stale-map-drag',deadline:Date.now()+5000,action:{kind:'overviewPan',center:{x:1000,y:1000},context:arguments[0]}}}));",[previousContext]);
  await until("return window.__staleMapReply?.ok===false;");await at('main');assert.equal(await js("return document.querySelector('#viewport').getAttribute('transform');"),newDeskCamera,'Old drag cannot pan a new desk');await at('overview');

  await at('main');await click('.desk-tab-select');await at('overview');await until("return getComputedStyle(document.querySelector('[data-overview-all]')).display!=='none';");
  await place('hidden');await at('main');await until("return document.querySelector('#overview-panel').hidden;");
  await chooseNative(js,'#desk-menu',0,4);await at('overview');await until("return document.body.dataset.panelReady==='true';");
  const instance=await js("return new URLSearchParams(location.search).get('instance');");
  await at('main');await js("return window.__TAURI__.core.invoke('desktop_panel_close',{panel:'overview',instance:arguments[0],force:false});",[instance]);
  await until("return !document.querySelector('#overview-panel').hidden;");
  assert.equal(await js("return document.querySelector('#desk-overview').dataset.corner;"),'bottom-right');
  assert.equal((await wd(`/session/${session}/window/handles`)).length,1);
  await place('top-left');
  await writeFile('/tmp/v060-overview.png',Buffer.from(await wd(`/session/${session}/screenshot`),'base64'));
  console.log('Map corners, native float, zoom/desk updates, hiding and restoration: PASS');
 }catch(error){try{console.error('PANEL',await js("return {role:document.documentElement.dataset.panelWindow,status:document.querySelector('#floating-panel-status')?.textContent};"));await at('main');console.error('OWNER',await js("return document.querySelector('#message')?.textContent;"));}catch{}throw error;}finally{
  if(session){try{await wd(`/session/${session}/window`,{handle:main});if(haveBackup)await js("if(arguments[0]===null)localStorage.removeItem('tabletop.format-styles.v1');else localStorage.setItem('tabletop.format-styles.v1',arguments[0]);return true;",[formatBackup]);await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}}
  driver.kill();await Promise.race([once(driver,'exit'),delay(1000).then(()=>driver.kill('SIGKILL'))]);
  await writeFile('/tmp/v060-floating-webdriver.log',logs);
 }
});
