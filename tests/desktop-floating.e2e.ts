import {desktopProfile} from './desktop-profile';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {createServer} from 'node:net';import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';import {setTimeout as delay} from 'node:timers/promises';
const binary=process.env.TABLETOP_DESKTOP_BINARY;
test('floating views share one owner, edit, search, align and return to docks',{timeout:120000,skip:!binary},async()=>{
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
  await js("document.querySelector('[data-add=text]').click();const input=document.querySelector('[data-inline-text]');input.value='# Float check\\n\\nFind this phrase';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));return true;");
  await until("return document.querySelectorAll('#objects > [data-id]').length===1;");
  for(const role of ['tools','inspector','alignment','search']){
   await at('main');if(role==='tools'){await click('#desktop-tools-placement');await until("return document.querySelector('#desktop-tools-menu').matches(':popover-open');");await click('[data-tool-placement=float]');}else await js("const select=document.querySelector('[data-panel-placement='+arguments[0]+']');select.value='float';select.dispatchEvent(new Event('change'));return true;",[role]);
   await until("return document.querySelector('[data-panel='+arguments[0]+']')?.hidden;".replace('arguments[0]',JSON.stringify(role)));
   await at(role);await until("return document.body.dataset.panelReady==='true';");
   assert.equal(await js("return document.querySelector('#floating-panel-status').textContent;"),'');
   await until("return !!document.querySelector('#app > .desktop-panel-group-heading > #floating-panel-placement');");
   assert.equal(await js("return document.querySelector('#floating-panel-placement').textContent.trim();"),'','Single floating placement also uses an icon-only button');
   const frame=await js("const p=new URLSearchParams(location.search);return window.__TAURI__.core.invoke('desktop_panel_hello',{panel:p.get('panel'),instance:p.get('instance')});");
   if(frame.platform==='linux')assert.equal(frame.frame,'gtk-utility');
   if(frame.platform==='windows')assert.equal(frame.frame,'windows-tool');
   if(frame.platform==='macos')assert.equal(frame.frame,'macos-standard-unverified');
   const japanese=await js("return document.documentElement.lang==='ja';");
   assert.equal(frame.title,(japanese?{tools:'ツール',inspector:'プロパティー群',alignment:'整列',search:'検索'}:{tools:'Tools',inspector:'Properties group',alignment:'Alignment',search:'Search'})[role as 'tools']);


   assert.ok(await js("return Math.abs(document.querySelector('.desktop-panel-group-heading').getBoundingClientRect().height-28)<1;"));

   if(role==='inspector')assert.ok((await js("return document.querySelector('#properties [name=width]').closest('label').querySelector('span').textContent;")).length>0,'Property captions must be translated');
   if(role==='tools'){
    assert.equal(await js("return document.querySelector('#sticker-controls').getClientRects().length;"),0,'Tools must not display inspector-only sticker settings');
    assert.ok(await js("return document.querySelector('#sticker-toolbar').getClientRects().length>0;"),'Sticker toolbar stays visible');
    const before=await js("return [document.querySelector('#default-width').value,document.querySelector('#default-opacity').value];");
    const fittedHeights:number[]=[];
    for(const [width,direction]of [[400,'column'],[700,'row'],[300,'column']] as const){
     await wd(`/session/${session}/window/rect`,{width,height:650});
     await until(`return ${width<=480?'innerWidth<=480':'innerWidth>480'};`);
     assert.deepEqual(await js("return [document.querySelector('#default-width').closest('label'),document.querySelector('#default-opacity').closest('label'),document.querySelector('.format-control')].map(node=>getComputedStyle(node).flexDirection);"),[direction,direction,direction]);
     assert.deepEqual(await js("return [document.querySelector('#default-width').value,document.querySelector('#default-opacity').value];"),before,'Resizing must preserve control values');
     if(direction==='column')assert.ok(await js("return document.querySelector('#numbering-settings').getBoundingClientRect().top>=document.querySelector('.format-control').getBoundingClientRect().bottom;"),'Pin settings must start after the stacked format section');

     await delay(650);
     fittedHeights.push(await js('return innerHeight;'));
     await click('#desk-link-options');await until("return document.querySelector('#desk-link-menu').matches(':popover-open');");
     assert.ok(await js("const menu=document.querySelector('#desk-link-menu');return menu.offsetHeight < menu.firstElementChild.offsetHeight * 3;"),'The two menu rows should not stretch to the window height');
     await click('#desk-link-menu [data-link-choice=desk]');
     assert.ok(await js("const r=document.querySelector('#desk-link-files').getBoundingClientRect();return r.width>0 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;"),'Desk links must fit in the floating tools window');
     if(width===300)await click('#desk-link-menu [data-link-choice=back]');
     await js("document.querySelector('#desk-link-menu').hidePopover();return true;");
    }
    assert.ok(fittedHeights[0]>fittedHeights[1]+60,'Wide Tools must shrink to its shorter content');
    assert.ok(fittedHeights[2]>fittedHeights[1]+60,'Narrow Tools must grow for wrapped controls');
    await wd(`/session/${session}/window/rect`,{width:300,height:800});
    await until('return innerHeight>600;');const manual=await js('return innerHeight;');await delay(500);
    assert.equal(await js('return innerHeight;'),manual,'Height-only resizing must remain intact');
   }

   await writeFile(`/tmp/v060-float-${role}.png`,Buffer.from(await wd(`/session/${session}/screenshot`),'base64'));
  }
  assert.equal((await wd(`/session/${session}/window/handles`)).length,5);
  await at('tools');await click('[data-add=rect]');await click(':popover-open [data-value=rect]');
  await at('main');await until("return document.querySelectorAll('#objects > [data-id]').length===2;");
  const rect=await js("return document.querySelector('#objects > [data-id]:last-child').dataset.id;");
  await at('inspector');await until("return document.querySelector('#selected-label').textContent.includes('rect-');");
  await js("const input=document.querySelector('#properties [name=width]');input.focus();input.value='240';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.blur();return true;");
  await at('main');await until("return document.querySelector('#properties [name=width]').value==='240';");
  await at('inspector');await until("return document.querySelector('#floating-panel-body').getAttribute('aria-busy')==='false';");
  await js("const input=document.querySelector('#properties [name=textFit]');input.value='fixed';input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
  await at('main');await until("return document.querySelector('#properties [name=textFit]').value==='fixed';");
  await js("const canvas=document.querySelector('#canvas');canvas.focus();canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true,cancelable:true}));return true;");
  await until("return document.querySelector('#selected-label').textContent.includes('2');");
  await at('alignment');await until("return document.querySelector('#alignment-count').textContent.includes('2')&&!document.querySelector('[data-align=left]').disabled;");await click('[data-align=left]');
  await at('main');await until("return document.querySelector('#properties [name=x]').dataset.mixed==='false';");
  await at('search');
  const hint=await js("return document.querySelector('#text-list-notice').textContent;");
  await js("const input=document.querySelector('#text-list-query');input.value='no-such-phrase';input.form.requestSubmit();return true;");
  await until("return document.querySelector('#floating-panel-body').getAttribute('aria-busy')==='false';");
  const emptyResult=await js("return [document.querySelector('#text-list-count').textContent,document.querySelector('#text-list-notice').textContent];");
  await at('main');
  const ownerEmpty=await js("return [document.querySelector('#text-list-count').textContent,document.querySelector('#text-list-notice').textContent];");
  assert.notEqual(ownerEmpty[1],hint);
  assert.deepEqual(emptyResult,ownerEmpty,'Both views show a completed search with zero matches');
  await at('search');await js("const input=document.querySelector('#text-list-query');input.value='Float';document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true;");
  await until("return document.querySelectorAll('.text-list-row').length===1;");await click('.text-list-row');
  await at('main');await until("return getSelection()?.toString()==='Float';");
  // Slots are owned by the main editor; floating capture must survive redocking.
  await at('tools');await until("return document.body.dataset.selectedType==='text';");
  const pinTitles=new Set<string>();
  for(const mode of ['all','pins','hidden']){
   const [current,title,aria]=await js("const b=document.querySelector('#label-descriptions');return [b.dataset.pinVisibility,b.title,b.getAttribute('aria-label')];");
   assert.equal(current,mode);
   assert.ok(title);assert.equal(aria,title);pinTitles.add(title);
   await click('#label-descriptions');
   await until("return document.querySelector('#floating-panel-body').getAttribute('aria-busy')==='false';");
  }
  assert.equal(pinTitles.size,3);
  await click('#format-open');await click('#format-capture-1');
  await until("return document.querySelector('#floating-panel-body').getAttribute('aria-busy')==='false';");
  await at('main');assert.ok(await js("return window.__TAURI__.core.invoke('desktop_config').then(data=>!!JSON.parse(data.settings.controls['tabletop.format-styles.v1']).slots[0]);"));
  const revision=await js("return document.querySelector('#revision').textContent.match(/\\d+/)[0];");
  await at('inspector');await until(`return document.body.dataset.ownerRevision===${JSON.stringify(revision)};`);
  const inspectorInstance=await js("return new URLSearchParams(location.search).get('instance');");
  await js("const input=document.querySelector('#properties [name=text]');input.focus();input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:''}));input.value+=' IME';input.dispatchEvent(new InputEvent('input',{bubbles:true,data:'IME',isComposing:true}));return true;");
  await delay(60);await at('main');await click('#undo');await click('[data-add=text]');assert.equal(await js("return document.querySelector('#revision').textContent.match(/\\d+/)[0];"),revision,'Owner Undo and Add are blocked while the floating editor composes');await click('#desk-tab-new');assert.equal(await js("return document.querySelectorAll('.desk-tab').length;"),1,'IME composition keeps the owner desk fixed');
  await js("return window.__TAURI__.core.invoke('desktop_panel_close',{panel:'inspector',instance:arguments[0],force:false}).then(()=>true);",[inspectorInstance]);
  await delay(80);assert.equal((await wd(`/session/${session}/window/handles`)).length,5,'Native close must retain a composing panel and leave other panels open');
  await at('inspector');await js("const input=document.querySelector('#properties [name=text]');input.blur();input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'IME'}));return true;");
  await delay(20);await js("document.querySelector('#properties [name=text]').blur();return true;");
  await at('main');await until("return document.querySelector('#properties [name=text]').value.endsWith(' IME');");
  await click('#desk-tab-new');await until("return document.querySelectorAll('.desk-tab').length===2;");
  await click('.desk-tab-select');await until("return document.querySelector('#properties [name=text]').value.endsWith(' IME');");
  // A failed local field validation must not discard input by closing the window.
  const keptWidth=await js("return document.querySelector('#properties [name=width]').value;");
  const latestRevision=await js("return document.querySelector('#revision').textContent.match(/\\d+/)[0];");
  await at('inspector');await until(`return document.body.dataset.ownerRevision===${JSON.stringify(latestRevision)};`);
  await js("const input=document.querySelector('#properties [name=width]');input.focus();input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));return true;");
  await at('main');await js("return window.__TAURI__.core.invoke('desktop_panel_close',{panel:'inspector',instance:arguments[0],force:false}).then(()=>true);",[inspectorInstance]);
  await at('inspector');await until("return !document.querySelector('#floating-discard').hidden;");
  assert.equal((await wd(`/session/${session}/window/handles`)).length,5);
  assert.equal(await js("return document.querySelector('#properties [name=width]').value;"),'','Invalid draft is retained before explicit discard');
  await click('#floating-discard');await at('main');await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.open);");await js("return window.__TAURI__.core.invoke('desktop_message_box_probe',{action:'cancel'});");await at('inspector');
  assert.equal((await wd(`/session/${session}/window/handles`)).length,5);
  assert.equal(await js("return document.querySelector('#properties [name=width]').value;"),'','Cancelling discard preserves the raw invalid draft');
  await click('#floating-discard');await at('main');await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.open);");await js("return window.__TAURI__.core.invoke('desktop_message_box_probe',{action:'confirm'});");
  await at('main');await until("return !document.querySelector('[data-panel=inspector]').hidden;");
  assert.equal(await js("return document.querySelector('#properties [name=width]').value;"),keptWidth);
  await js("const select=document.querySelector('[data-panel-placement=inspector]');select.value='float';select.dispatchEvent(new Event('change'));return true;");
  await at('inspector');await until("return document.body.dataset.panelReady==='true';");
  assert.ok(await js("return document.querySelector('#properties [name=text]').value.endsWith(' IME');"));
  // Correcting an invalid draft back to its original value is a valid no-op commit.
  await js("const input=document.querySelector('#properties [name=width]');input.focus();input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.blur();return true;");
  await until("return !document.querySelector('#floating-discard').hidden;");
  await js("const input=document.querySelector('#properties [name=width]');input.focus();input.value=arguments[0];input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.blur();return true;",[keptWidth]);
  await until("return document.querySelector('#floating-discard').hidden&&document.querySelector('#floating-panel-status').hidden&&document.querySelector('#floating-panel-body').getAttribute('aria-busy')!=='true';");
  await at('main');const priorTabs=await js("return document.querySelectorAll('.desk-tab').length;");await click('#desk-tab-new');await until(`return document.querySelectorAll('.desk-tab').length===${priorTabs+1};`);await click('.desk-tab.active .desk-tab-close');await until(`return document.querySelectorAll('.desk-tab').length===${priorTabs};`);
  // A normal close uses the panel's own close request, committing drafts before returning to its previous edge.
  await at('inspector');
  const position=await js("const rect=document.querySelector('#floating-panel-placement').getBoundingClientRect();return {x:(rect.x+rect.width/2)*devicePixelRatio,y:(rect.y+rect.height/2)*devicePixelRatio};");
  await wd(`/session/${session}/actions`,{actions:[{type:'pointer',id:'dock-mouse',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',origin:'viewport',x:Math.round(position.x),y:Math.round(position.y)},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
  await until("return document.querySelector('#floating-panel-menu').matches(':popover-open');");
  assert.equal(await js("return document.querySelectorAll('#floating-panel-menu [data-dock-edge]').length;"),2);
  await click('#floating-panel-menu [data-dock-edge=left]');
  await at('main');await until("return !document.querySelector('[data-panel=inspector]').hidden&&document.querySelector('[data-panel=inspector]').dataset.edge==='left';");
  assert.equal((await wd(`/session/${session}/window/handles`)).length,4);
  assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),2);
  await at('alignment');const alignmentInstance=await js("return new URLSearchParams(location.search).get('instance');");await at('main');
  await js("return window.__TAURI__.core.invoke('desktop_panel_close',{panel:'alignment',instance:arguments[0],force:false}).then(()=>true);",[alignmentInstance]);
  await until("return !document.querySelector('[data-panel=alignment]').hidden;");
  assert.equal((await wd(`/session/${session}/window/handles`)).length,3,'A native close targets one panel only');
  assert.ok(rect.startsWith('rect-'));
  // Exercise the real multi-file change handler with two selected image files.
  await at('tools');await until("return document.querySelector('#floating-panel-body').getAttribute('aria-busy')==='false';");
  await js("const input=document.querySelector('input[type=file]');input.click=()=>{};document.querySelector('#image').click();const data=new DataTransfer(),canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;canvas.getContext('2d').fillRect(0,0,4,4);const source=atob(canvas.toDataURL('image/png').split(',')[1]);for(let i=0;i<2;i++){data.items.add(new File([Uint8Array.from(source,c=>c.charCodeAt(0))],'pair-'+i+'.png',{type:'image/png'}));}input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
  await at('main');await until("return document.querySelectorAll('#objects > [data-id]').length===4;");
  const positions=await js("return Array.from(document.querySelectorAll('#objects > [data-id^=image-]'),node=>{const {x,y}=node.getBoundingClientRect();return [x,y];});");
  assert.equal(positions.length,2);
  assert.notEqual(positions[0][0],positions[1][0]);
  assert.notEqual(positions[0][1],positions[1][1]);
  const imagesRevision=await js("return document.querySelector('#revision').textContent.match(/\\d+/)[0];");await at('tools');await until(`return document.body.dataset.ownerRevision===${JSON.stringify(imagesRevision)};`);await at('tools');assert.ok(await js("const s=document.querySelector('#floating-panel-status');return s.hidden||!s.textContent;"),'Successful image insertion must not show a draft conflict');
  await js("const input=document.querySelector('input[type=file]');input.click=()=>{};document.querySelector('#image').click();const data=new DataTransfer(),canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;const source=atob(canvas.toDataURL('image/png').split(',')[1]);data.items.add(new File([Uint8Array.from(source,c=>c.charCodeAt(0))],'first.png',{type:'image/png'}));data.items.add(new File([new Uint8Array(10_000_001)],'too-large.png',{type:'image/png'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
  await at('main');await until("return document.querySelectorAll('#objects > [data-id]').length===5;");const partialRevision=await js("return document.querySelector('#revision').textContent.match(/\\d+/)[0];");await at('tools');await until(`return document.body.dataset.ownerRevision===${JSON.stringify(partialRevision)}&&document.querySelector('#floating-panel-status').textContent.replaceAll(' ', '').includes('10MB');`);assert.equal(await js("return document.querySelector('#floating-discard').hidden;"),true,'Image failure must not create a form-draft discard lock');
  // Search buttons forward desk history keys. Search inputs keep native text history.
  await at('search');await until(`return document.body.dataset.ownerRevision===${JSON.stringify(partialRevision)};`);
  assert.equal(await js("return document.querySelector('#text-list-query').dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));"),true);
  for(const [key,count] of [['z',4],['y',5]] as const){
   assert.equal(await js("return document.querySelector('#text-list-clear').dispatchEvent(new KeyboardEvent('keydown',{key:arguments[0],ctrlKey:true,bubbles:true,cancelable:true}));",[key]),false);
   await until("return document.querySelector('#floating-panel-body').getAttribute('aria-busy')==='false';");
   await at('main');await until(`return document.querySelectorAll('#objects > [data-id]').length===${count};`);
   await at('search');
  }
  await at('main');await click('#desk-tab-new');await until(`return document.querySelectorAll('.desk-tab').length===${priorTabs+1};`);
  console.log('Four native panels, owner creation/property edit/search/focus and dock return: PASS');
 }catch(error){try{console.error('PANEL',await js("return {role:document.documentElement.dataset.panelWindow,status:document.querySelector('#floating-panel-status')?.textContent};"));await at('main');console.error('OWNER',await js("return document.querySelector('#message')?.textContent;"));}catch{}throw error;}finally{
  if(session){try{await wd(`/session/${session}/window`,{handle:main});if(haveBackup)await js("if(arguments[0]===null)localStorage.removeItem('tabletop.format-styles.v1');else localStorage.setItem('tabletop.format-styles.v1',arguments[0]);return true;",[formatBackup]);await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}}
  driver.kill();await Promise.race([once(driver,'exit'),delay(1000).then(()=>driver.kill('SIGKILL'))]);
  await writeFile('/tmp/v060-floating-webdriver.log',logs);
 }
});
