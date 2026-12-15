import {test} from 'node:test';import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {createServer} from 'node:net';import {once} from 'node:events';
import {writeFile,readFile,mkdtemp,rm,mkdir,chmod} from 'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';import{Desk}from'../src/model';import{encodeDeskFile}from'../src/desk-file';import {setTimeout as delay} from 'node:timers/promises';
const binary=process.env.TABLETOP_DESKTOP_BINARY;
test('card images use inert native previews and HTTP links use the default browser',{timeout:120000,skip:!binary},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'tabletop-preview-test-'));const bin=join(directory,'bin'),opened=join(directory,'opened');await mkdir(bin);await writeFile(join(bin,'xdg-open'),`#!/bin/sh\nprintf '%s' "$1" > "$TABLETOP_PREVIEW_OPEN_LOG"\n`);await chmod(join(bin,'xdg-open'),0o755);
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as {port:number}).port;await new Promise<void>(resolve=>probe.close(()=>resolve()));
 const driver=spawn('WebKitWebDriver',['--host=127.0.0.1',`--port=${port}`],{env:{...process.env,TAURI_WEBVIEW_AUTOMATION:'true',PATH:bin+':'+process.env.PATH,TABLETOP_PREVIEW_OPEN_LOG:opened},stdio:['ignore','pipe','pipe']});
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
  async function menu(id:string){await click('#file-menu');await click(id);}
  const dirty=()=>js("return document.querySelector('.desk-tab.active .desk-tab-select').textContent.startsWith('● ');");
  async function saved(){await until("return !document.querySelector('.desk-tab.active .desk-tab-select').textContent.startsWith('● ');");}
  async function add(text:string){const n=await js("return document.querySelectorAll('#objects > [data-id]').length;");await js("document.querySelector('[data-add=text]').click();const input=document.querySelector('[data-inline-text]');input.value=arguments[0];input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));return true;",[text]);await until(`return document.querySelectorAll('#objects > [data-id]').length===${n+1};`);}



  const sources=await js("const c=document.createElement('canvas');c.width=12;c.height=8;const x=c.getContext('2d');x.fillStyle='red';x.fillRect(0,0,12,8);return {png:c.toDataURL('image/png'),jpg:c.toDataURL('image/jpeg')};");
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><script>window.evil=true</script><rect width="120" height="80" fill="red"/></svg>';
  const fixture=new Desk();fixture.replaceDocument({settings:fixture.settingsSnapshot(),objects:[
   {id:'picture',type:'image',x:0,y:0,width:150,height:120,text:'Picture',src:sources.png,url:'https://example.com/picture'},
   {id:'jpeg',type:'image',x:200,y:0,width:150,height:120,text:'JPEG',src:sources.jpg},
   {id:'svg',type:'svg',x:400,y:0,width:150,height:120,text:'SVG',src:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')},
   {id:'doodle',type:'svg',x:600,y:0,width:150,height:120,text:'Doodle',src:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64'),doodle:{background:'#ffffff',offset:{x:0,y:0},strokes:[{tool:'pen',color:'#ff0000',width:4,points:[{x:5,y:5},{x:50,y:40}]}]}},
   {id:'mermaid',type:'mermaid',x:0,y:200,width:300,height:220,text:'Mermaid',mermaidSource:'flowchart LR\n A[Start] --> B[End]'},
   {id:'wireloom',type:'wireloom',x:400,y:200,width:300,height:220,text:'Wireloom',wireloomSource:'window "Test":\n  panel:\n    button "Save" primary'},
   {id:'qr',type:'qrcode',x:800,y:200,width:220,height:220,text:'QR',qrText:'https://example.com/qr'},
   {id:'url',type:'link',x:0,y:500,width:300,height:100,text:'URL',url:'https://example.com/card'},
   {id:'note',type:'text',x:400,y:500,width:400,height:160,text:'[Markdown URL](https://example.com/markdown)'}
  ]});
  const encoded=Buffer.from(await encodeDeskFile(fixture)).toString('base64');await js("const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(arguments[0]),c=>c.charCodeAt(0))],'fixture.tabletop'));const input=document.querySelector('#desk-file');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;",[encoded]);await confirm('confirm');await until("return document.querySelectorAll('#objects > [data-id]').length===9;");
  const before=await js("return {revision:document.querySelector('#revision').textContent,file:document.querySelector('#desk-file-status').textContent};");
  const handles:string[]=[];
  const press=(selector:string)=>js("document.querySelector(arguments[0]).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));return true;",[selector]);
  async function verifyImageCopy(){
  async function trustedClick(selector:string){await js("document.querySelector(arguments[0]).focus();return true;",[selector]);await wd(`/session/${session}/actions`,{actions:[{id:'preview-keyboard',type:'key',actions:[{type:'keyDown',value:'\uE007'},{type:'keyUp',value:'\uE007'}]}]});await wd(`/session/${session}/actions`,undefined,'DELETE');}
  await js("const button=document.createElement('button');button.id='clipboard-test';button.textContent='Clipboard';button.style.cssText='position:fixed;left:0;top:0;width:200px;height:100px;z-index:1000';button.onclick=()=>{navigator.clipboard.read().then(async items=>{window.__oldClipboard=await Promise.all(items.map(async item=>new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type=>[type,await item.getType(type)]))))));window.__clipboardBackup=true;}).catch(e=>window.__clipboardBackup=String(e));};document.body.append(button);return true;");
  await trustedClick('#clipboard-test');await until('return !!window.__clipboardBackup;');assert.equal(await js('return window.__clipboardBackup;'),true);
  await js("document.querySelector('#clipboard-test').remove();return true;");await trustedClick('#preview-copy');await until("return document.querySelector('#preview-status').textContent.includes('コピー');");
  await js("const button=document.createElement('button');button.id='clipboard-test';button.textContent='Restore';button.style.cssText='position:fixed;left:0;top:0;width:200px;height:100px;z-index:1000';button.onclick=()=>{navigator.clipboard.read().then(async items=>{window.__copiedImage=items.some(i=>i.types.includes('image/png'));if(window.__oldClipboard.length)await navigator.clipboard.write(window.__oldClipboard);window.__clipboardRestored=true;}).catch(e=>window.__clipboardRestored=String(e));};document.body.append(button);return true;");
  await trustedClick('#clipboard-test');await until('return !!window.__clipboardRestored;');assert.equal(await js('return window.__copiedImage;'),true);assert.equal(await js('return window.__clipboardRestored;'),true);await js("document.querySelector('#clipboard-test').remove();return true;");
  }
  for(const [id,format] of [['picture','png'],['jpeg','jpg'],['svg','svg'],['doodle','svg'],['mermaid','svg'],['wireloom','svg'],['qr','svg']]){
   await wd(`/session/${session}/window`,{handle:main});assert.ok((await js("return document.querySelector(arguments[0]).getAttribute('aria-label');",['[data-open-media='+id+']'])).includes('プレビューを開く'));
   await press('[data-open-media='+id+']');let next='';const deadline=Date.now()+20000;while(!next&&Date.now()<deadline){for(const h of await wd(`/session/${session}/window/handles`)){if(h===main||handles.includes(h))continue;await wd(`/session/${session}/window`,{handle:h});if(await js("return document.body.dataset.previewReady==='true';")){next=h;break;}}if(!next)await delay(30);}assert.ok(next,'Preview for '+id);handles.push(next);
   const info=await js("return window.__TAURI__.core.invoke('desktop_preview_read',{offset:0});");assert.equal(info.format,format);assert.equal(await js("return window.evil===undefined&&document.querySelectorAll('#preview-viewport svg,script:not([type=module])').length===0;"),true);
   if(id==='svg')await verifyImageCopy();
   if(id==='svg'||id==='doodle'||id==='jpeg'){
    const path=join(directory,id+'.'+format);await click('#preview-save');await wd(`/session/${session}/window`,{handle:main});await choose(path);await wd(`/session/${session}/window`,{handle:next});await until(`return document.querySelector('#preview-status').textContent.includes(${JSON.stringify(id+'.'+format)});`);const bytes=await readFile(path);if(id==='svg')assert.equal(bytes.toString(),svg);if(id==='doodle')assert.ok(bytes.toString().includes('#ff0000'));if(id==='jpeg')assert.equal(bytes.subarray(0,3).toString('hex'),'ffd8ff');
   }
  }
  await wd(`/session/${session}/window`,{handle:main});assert.deepEqual(await js("return {revision:document.querySelector('#revision').textContent,file:document.querySelector('#desk-file-status').textContent};"),before);
  assert.equal(await js("return window.__TAURI__.core.invoke('desktop_open_url',{url:'javascript:alert(1)'}).then(()=>false,()=>true);"),true);
  async function checkUrl(selector:string,url:string){await press(selector);const deadline=Date.now()+5000;let last='';while(Date.now()<deadline){try{last=(await readFile(opened)).toString();if(last===url)return;}catch{}await delay(25);}assert.equal(last,url);}
  await checkUrl('[data-open-url=picture]','https://example.com/picture');await checkUrl('[data-open-url=url]','https://example.com/card');await checkUrl('[data-markdown-link]','https://example.com/markdown');
  await js("const node=document.querySelector('[data-id=picture]');node.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}));node.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,pointerId:1}));return true;");
  await until("return !document.querySelector('#open-url').hidden;");await checkUrl('#open-url','https://example.com/picture');
  await js("const s=document.querySelector('[data-panel-placement=inspector]');s.value='float';s.dispatchEvent(new Event('change'));return true;");await at('inspector');await until("return document.body.dataset.panelReady==='true'&&!document.querySelector('#open-url').hidden;");await checkUrl('#open-url','https://example.com/picture');
  await wd(`/session/${session}/window`,{handle:main});assert.equal(await js('return window.evil===undefined;'),true);assert.equal((await wd(`/session/${session}/window/handles`)).length,handles.length+2,'URL actions do not create another app WebView');
  console.log('PNG/JPEG/SVG/doodle/Mermaid/Wireloom/QR previews, original-format save, inert SVG and main/floating browser links: PASS');
 }catch(error){console.error(error);try{console.error('PANEL',await js("return {role:document.documentElement.dataset.panelWindow,status:document.querySelector('#floating-panel-status')?.textContent};"));await at('main');console.error('OWNER',await js("return document.querySelector('#message')?.textContent;"));}catch{}throw error;}finally{
  if(session){try{await wd(`/session/${session}/window`,{handle:main});if(haveBackup)await js("if(arguments[0]===null)localStorage.removeItem('tabletop.format-styles.v1');else localStorage.setItem('tabletop.format-styles.v1',arguments[0]);return true;",[formatBackup]);await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}}
  driver.kill();await Promise.race([once(driver,'exit'),delay(1000).then(()=>driver.kill('SIGKILL'))]);
  await writeFile('/tmp/v060-card-preview-webdriver.log',logs);await rm(directory,{recursive:true,force:true});
 }
});
