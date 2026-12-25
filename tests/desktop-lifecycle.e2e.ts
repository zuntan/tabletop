import {desktopProfile} from './desktop-profile';
import {chooseNative} from './native-menu';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

const binary=process.env.TABLETOP_DESKTOP_BINARY;
test('native editor keeps shared rendering, field Undo and document Undo',{timeout:60_000,skip:!binary},async()=>{
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=(probe.address() as {port:number}).port;await new Promise<void>(done=>probe.close(()=>done()));
  const driver=spawn(process.env.TABLETOP_WEBKIT_DRIVER??'WebKitWebDriver',['--host=127.0.0.1',`--port=${port}`],{
    env:{...process.env,...await desktopProfile()},stdio:['ignore','pipe','pipe'],
  });
  let logs='',session='';driver.stdout.on('data',b=>{logs+=String(b);});driver.stderr.on('data',b=>{logs+=String(b);});
  const base=`http://127.0.0.1:${port}`;
  async function wd(path:string,body?:unknown,method=body===undefined?'GET':'POST'):Promise<any>{
    const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10_000)});
    const result=await response.json();if(!response.ok||result.value?.error)throw Error(JSON.stringify(result.value));return result.value;
  }
  const js=(script:string,args:unknown[]=[])=>wd(`/session/${session}/execute/sync`,{script,args});
  let coordinates:{sx:number;sy:number;ox:number;oy:number}|undefined;
  async function pointer(x:number,y:number,press=false){
    await wd(`/session/${session}/actions`,{actions:[{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[
      {type:'pointerMove',origin:'viewport',x:Math.round(x),y:Math.round(y)},...(press?[{type:'pointerDown',button:0},{type:'pointerUp',button:0}]:[])
    ]}]});
  }
  async function click(selector:string){
    if(!coordinates){
      await js("window.addEventListener('pointermove',e=>window.__observedPointer={x:e.clientX,y:e.clientY},true);return true;");
      // WebKit may acknowledge an action before the page receives pointermove.
      await pointer(40,40);await until('return !!window.__observedPointer;');
      const a=await js('window.__firstPointer=window.__observedPointer;return window.__firstPointer;');
      await pointer(100,100);await until('return window.__observedPointer!==window.__firstPointer;');
      const b=await js('return window.__observedPointer;');
      const sx=(b.x-a.x)/60,sy=(b.y-a.y)/60;
      assert.ok(sx>.5&&sx<2&&sy>.5&&sy<2,'Unexpected WebDriver coordinate mapping');
      coordinates={sx,sy,ox:a.x-40*sx,oy:a.y-40*sy};console.log('WebDriver input mapping',coordinates);
    }
    const target=await js("const r=document.querySelector(arguments[0]).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};",[selector]);
    const {sx,sy,ox,oy}=coordinates;
    await pointer((target.x-ox)/sx,(target.y-oy)/sy);
    await until(`const p=window.__observedPointer;return document.querySelector(${JSON.stringify(selector)}).contains(document.elementFromPoint(p.x,p.y));`);
    assert.equal(await js("const p=window.__observedPointer;return document.querySelector(arguments[0]).contains(document.elementFromPoint(p.x,p.y));",[selector]),true,'Pointer must reach the intended element before clicking');
    await pointer((target.x-ox)/sx,(target.y-oy)/sy,true);
    await wd(`/session/${session}/actions`,undefined,'DELETE');
  }
  async function until(script:string){
    const deadline=Date.now()+10_000;
    while(Date.now()<deadline){if(await js(script))return;await delay(20);}
    throw Error('Native view did not reach the expected state');
  }
  async function keys(key:string,shift=false){
    await wd(`/session/${session}/actions`,{actions:[{type:'key',id:'keyboard',actions:[
      {type:'keyDown',value:'\uE009'},...(shift?[{type:'keyDown',value:'\uE008'}]:[]),
      {type:'keyDown',value:key},{type:'keyUp',value:key},...(shift?[{type:'keyUp',value:'\uE008'}]:[]),{type:'keyUp',value:'\uE009'},
    ]}]});
    await wd(`/session/${session}/actions`,undefined,'DELETE');
  }
  try{
    const deadline=Date.now()+5_000;
    while(true){try{await wd('/status');break;}catch(error){if(Date.now()>deadline)throw error;await delay(30);}}
    const started=await wd('/session',{capabilities:{alwaysMatch:{'webkitgtk:browserOptions':{binary}}}});session=started.sessionId;
    await until("return document.documentElement.dataset.appMode==='desktop'&&document.querySelector('#connection')?.getAttribute('data-i18n')==='files:desktopReady';");
    assert.ok(Math.abs(await js("return document.querySelector('header').getBoundingClientRect().height;")-36)<.5);
    assert.ok(Math.abs(await js("return document.querySelector('main').getBoundingClientRect().top-document.querySelector('header').getBoundingClientRect().bottom;"))<.5);
    assert.ok(Math.abs(await js("return document.querySelector('#desk-tabs').getBoundingClientRect().height;")-40)<.5);
    assert.ok(Math.abs(await js("return document.querySelector('.desk-tab').getBoundingClientRect().width;")-176)<.5);
    assert.equal(await js("return !document.querySelector('header .brand img')&&!!document.querySelector('header #desk-name')&&!document.querySelector('#topbar-toggle');"),true);
    assert.equal(await js("return !!document.querySelector('#desk-tabs .toolbar-view')&&document.querySelectorAll('.sidebar-tabs button:not([hidden])').length===3;"),true);
    await js("const e=document.querySelector('#tab-properties');e.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));return true;");
    assert.equal(await js("return document.querySelector('.sidebar-tabs [aria-selected=true]').id;"),'tab-objects');
    await js("document.querySelector('#tab-properties').click();return true;");
    await js("document.querySelector('#edit-desk-name').click();return true;");
    assert.equal(await js("return [...document.querySelectorAll('.desk-name-actions button')].every(button=>{const r=button.getBoundingClientRect();return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});"),true,'Desk name actions must be visible and reachable outside the compact header');
    await js("document.querySelector('.desk-name-actions button:last-child').click();return true;");
    assert.ok(await js("const b=document.querySelector('#view-center'),r=b.getBoundingClientRect(),bar=document.querySelector('.toolbar-view').getBoundingClientRect();return r.right<=bar.right+1&&r.right<=innerWidth&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));"),'Origin-center button must fit inside the visible mini toolbar');
    const dockRevision=await js("return document.querySelector('#revision').textContent;");
    for(const edge of ['left','bottom','right','top']){
      await click('#desktop-tools-placement');
      await until("return document.querySelector('#desktop-tools-menu').matches(':popover-open');");
      assert.equal(await js("return document.querySelector('#desktop-tools-placement').textContent.trim();"),'');
      assert.equal(await js("return document.querySelector('[data-panel-placement=tools]').hidden;"),true);
      assert.equal(await js("return document.querySelectorAll('#desktop-tools-menu [data-tool-placement]').length;"),6);
      await click(`[data-tool-placement=${edge}]`);
      assert.equal(await js("return document.querySelector('[data-panel=tools]').parentElement.classList.contains('desktop-dock-'+arguments[0]);",[edge]),true);
      assert.equal(await js("return document.querySelector('#revision').textContent;"),dockRevision);
      assert.deepEqual(await js("const b=document.querySelector('[data-panel=tools] .desktop-dock-title');return [b.hidden,b.disabled];"),[false,edge==='left'||edge==='right'],'Tools caption stays visible; side docks disable collapse');
      assert.ok(await js("const b=document.querySelector('[data-panel=tools] .desktop-dock-title');return b.textContent.trim().length>0&&b.getBoundingClientRect().width>0;"),'Tools caption must remain visible at every edge');
      if(edge==='left'||edge==='right')assert.equal(await js("const tools=document.querySelector('[data-panel=tools]');return tools.parentElement.firstElementChild===tools;"),true,'Tools must precede the other side-docked panels');
      if(edge==='left'||edge==='right')assert.ok(await js("return document.querySelector('#numbering-settings').getBoundingClientRect().top>=document.querySelector('.format-control').getBoundingClientRect().bottom;"),'Side-docked pin settings start on a new row');

    }
    await js("const b=document.querySelector('.desktop-dock-right [data-panel-tab=search]');b.click();return true;");
    assert.equal(await js("return document.querySelector('#panel-search').getBoundingClientRect().height>0;"),true);
    const mainHandle=await wd(`/session/${session}/window`);
    for(const method of ['button','escape']){
      await chooseNative(js,'#desk-menu',4);
      let handles:string[]=[];const deadline=Date.now()+5000;
      while(Date.now()<deadline){handles=await wd(`/session/${session}/window/handles`);if(handles.length===2)break;await delay(25);}
      assert.equal(handles.length,2,'AI management opens a separate native window');
      const modal=handles.find(handle=>handle!==mainHandle)!;
      await wd(`/session/${session}/window`,{handle:modal});
      await until("return !!document.querySelector('#modal button');");
      assert.match(await js("return document.querySelector('#modal p').textContent;"),/No connected agents|接続中のAIはありません/);
      await js(method==='escape'?"document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return true;":"document.querySelector('#modal button').click();return true;");
      await wd(`/session/${session}/window`,{handle:mainHandle});
      await until("return document.querySelector('#desk-menu').getAttribute('aria-expanded')==='false';");
      // Native close notification must release the JS modal guard too.
      await delay(80);
      await js("document.querySelector('#desk-tab-new').click();return true;");
      assert.equal(await js("return document.querySelectorAll('.desk-tab').length;"),2,'Closing the modal releases desk switching');
      await js("document.querySelector('.desk-tab.active .desk-tab-close').click();return true;");
      assert.equal(await js("return document.querySelectorAll('.desk-tab').length;"),1);
    }
    await js("window.__nativeErrors=[];window.addEventListener('error',e=>__nativeErrors.push(e.message));window.addEventListener('unhandledrejection',e=>__nativeErrors.push(String(e.reason)));document.querySelector('[data-add=text]').click();return true;");
    const content='## Native check\n\n日本語とEnglish\n\n- [x] checked\n- [ ] unchecked\n\n![missing](tabletop://./missing)';
    assert.equal(await js("const e=document.querySelector('[data-inline-text]');e.focus();return document.execCommand('insertText',false,arguments[0]);",[content]),true);
    const value=()=>js("return document.querySelector('[data-inline-text]').value;");
    assert.equal(await value(),content);await keys('z');assert.equal(await value(),'');
    await keys('z',true);assert.equal(await value(),content);
    await keys('\uE007');
    await until("return document.querySelectorAll('#objects > [data-id]').length===1&&!document.querySelector('[data-inline-text]');");
    assert.match(await js("return document.querySelector('.markdown-text').textContent;"),/日本語とEnglish/);
    assert.equal(await js("return document.querySelectorAll('.markdown-text input:checked').length;"),1);
    await js('document.activeElement?.blur();return true;');await keys('z');
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),0);
    await keys('z',true);
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),1);
    const screenshot=await wd(`/session/${session}/screenshot`);
    await writeFile('/tmp/v060-native-lifecycle.png',Buffer.from(screenshot,'base64'));
    const rects=await js("return [...document.querySelectorAll('.task-list-checkbox')].map(e=>{const r=e.getBoundingClientRect();return {checked:e.checked,x:r.x*devicePixelRatio,y:r.y*devicePixelRatio,width:r.width*devicePixelRatio,height:r.height*devicePixelRatio};});");
    const pixelScript=`
    const done=arguments[arguments.length-1],data=arguments[0],rects=arguments[1];
    const image=new Image();image.onload=()=>{try{
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
      done(rects.map(r=>{let ink=0;const x=Math.ceil(r.x+r.width*.24),y=Math.ceil(r.y+r.height*.24),right=Math.floor(r.x+r.width*.76),bottom=Math.floor(r.y+r.height*.76);
        for(let yy=y;yy<=bottom;yy++)for(let xx=x;xx<=right;xx++){const p=ctx.getImageData(xx,yy,1,1).data;if(p[3]>200&&(p[0]+p[1]+p[2])/3<150)ink++;}
        return{checked:r.checked,ink};}));
    }catch(e){done({error:String(e)})}};image.onerror=()=>done({error:'Image decode failed'});image.src=data;
  `;
    const samples=await wd(`/session/${session}/execute/async`,{script:pixelScript,args:['data:image/png;base64,'+screenshot,rects]});
    assert.ok(Array.isArray(samples),JSON.stringify(samples));
    for(const sample of samples)assert.ok(sample.checked?sample.ink>=2:sample.ink===0,JSON.stringify(sample));
    // Live tabs must preserve different documents, histories, cameras and searches using one UI.
    const firstTab=await js("return document.querySelector('.desk-tab.active').dataset.sessionId;");
    await js("document.querySelector('#tab-search').click();return true;");
    // Set the first logical search directly through its user form.
    await js("const e=document.querySelector('#text-list-query');e.value='Native';e.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#text-list-search').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true;");
    await until("return document.querySelectorAll('.text-list-row').length===1;");
    await js("document.querySelector('.text-list-row').click();return true;");
    await until("return !!document.querySelector('#canvas').dataset.textSelection&&getSelection()?.toString()==='Native';");
    const firstCamera=await js("return document.querySelector('#viewport').getAttribute('transform');");
    await click('#desk-tab-new');
    assert.equal(await js("return document.querySelectorAll('.desk-tab').length;"),2);
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),0);
    assert.equal(await js("return document.querySelectorAll('.text-list-row').length;"),0);
    await js("document.querySelector('[data-add=rect]').click();document.querySelector(':popover-open [data-value=rect]').click();return true;");
    const secondTab=await js("return document.querySelector('.desk-tab.active').dataset.sessionId;");
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),1);
    await js("document.querySelector('#zoom-in').click();return true;");
    await until("return document.querySelector('#zoom-reset').textContent!=='100%';");
    await delay(350);const secondCamera=await js("return document.querySelector('#viewport').getAttribute('transform');");
    assert.notEqual(secondCamera,firstCamera);
    await click('#desk-tab-'+firstTab);
    assert.match(await js("return document.querySelector('.markdown-text').textContent;"),/日本語とEnglish/);
    assert.equal(await js("return document.querySelectorAll('.text-list-row').length;"),1);
    assert.equal(await js("return document.querySelector('#text-list-query').value;"),'Native');
    assert.equal(await js("return getSelection()?.toString();"),'Native');
    assert.equal(await js("return document.querySelector('#viewport').getAttribute('transform');"),firstCamera);
    await js("document.getElementById('desk-tab-'+arguments[0]).focus();return true;",[firstTab]);await keys('z');
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),0);
    await js("document.getElementById('desk-tab-'+arguments[0]).click();return true;",[secondTab]);
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),1);
    assert.equal(await js("return document.querySelector('#objects .markdown-text')===null;"),true);
    assert.equal(await js("return document.querySelector('#viewport').getAttribute('transform');"),secondCamera);
    assert.equal(await js("return document.querySelectorAll('#authoring-tools').length;"),1);
    await writeFile('/tmp/v060-native-tabs.png',Buffer.from(await wd(`/session/${session}/screenshot`),'base64'));
    await js(`
      window.__originalDecode=HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode=function(){const image=this;return new Promise((resolve,reject)=>{window.__releaseImage=()=>__originalDecode.call(image).then(resolve,reject);});};
      const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),c=>c.charCodeAt(0));
      const data=new DataTransfer();data.items.add(new File([bytes],'delayed.png',{type:'image/png'}));
      const input=document.querySelector('#file');input.files=data.files;input.dispatchEvent(new Event('change'));return true;
    `);
    await until("return typeof window.__releaseImage==='function';");
    await js("const c=document.querySelector('#canvas');for(const type of ['pointerdown','pointerup'])c.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:72,isPrimary:true,button:0,clientX:80,clientY:400}));document.getElementById('desk-tab-'+arguments[0]).click();return true;",[firstTab]);
    assert.equal(await js("return document.querySelector('.desk-tab.active').dataset.sessionId;"),secondTab);
    await js("HTMLImageElement.prototype.decode=__originalDecode;window.__releaseImage();return true;");
    await until("return document.querySelectorAll('#objects > [data-id]').length===2;");
    await js("document.getElementById('desk-tab-'+arguments[0]).click();return true;",[firstTab]);
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),0);
    await js("document.getElementById('desk-tab-'+arguments[0]).click();return true;",[secondTab]);
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),2);
    // Keep file drops outside the desk from navigating the WebView.
    const dropImage=(selector:string)=>js(`
      const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),c=>c.charCodeAt(0));
      const data=new DataTransfer();data.items.add(new File([bytes],'dropped.png',{type:'image/png'}));
      return ['dragover','drop'].map(type=>document.querySelector(arguments[0]).dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:data})));
    `,[selector]);
    assert.deepEqual(await dropImage('#desk-tab-new'),[false,false]);
    assert.equal(await js("return document.querySelectorAll('#objects > [data-id]').length;"),2);
    assert.deepEqual(await dropImage('#workspace'),[false,false]);
    await until("return document.querySelectorAll('#objects > [data-id]').length===3;");
    // Close a background dirty tab; Cancel must retain both documents.
    await js("document.querySelector('[data-session-id=\"'+arguments[0]+'\"] .desk-tab-close').click();return true;",[firstTab]);
    await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.open);");
    await js("return window.__TAURI__.core.invoke('desktop_message_box_probe',{action:'cancel'});");
    assert.equal(await js("return document.querySelectorAll('.desk-tab').length;"),2);
    // A second click and explicit discard closes only the selected tab.
    await js("document.querySelector('[data-session-id=\"'+arguments[0]+'\"] .desk-tab-close').click();return true;",[firstTab]);
    await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.open);");
    await js("return window.__TAURI__.core.invoke('desktop_message_box_probe',{action:'discard'});");
    assert.equal(await js("return document.querySelectorAll('.desk-tab').length;"),1);
    assert.equal(await js("return document.querySelector('.desk-tab.active').dataset.sessionId;"),secondTab);
    assert.equal(await js("return document.querySelector('#download-desk').disabled;"),true);
    // A blocked browser-style download must not mark this native document saved.
    await js("document.querySelector('#download-desk').dispatchEvent(new Event('click'));return true;");
    await js("return window.__TAURI__.event.emit('desktop-close-requested').then(()=>true);");
    await until("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>v.open);");
    await js("return window.__TAURI__.core.invoke('desktop_message_box_probe',{action:'cancel'});");
    assert.equal(await js("return window.__TAURI__.core.invoke('desktop_message_box_probe').then(v=>!v.open);"),true);
    assert.deepEqual(await js('return window.__nativeErrors;'),[]);
    console.log('Native field Undo/Redo, document Undo/Redo, Japanese/English rendering and screenshot: PASS');
  }finally{
    if(session){try{await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}try{await wd(`/session/${session}`,undefined,'DELETE');}catch{}}
    driver.kill();if(driver.exitCode===null)await Promise.race([once(driver,'exit'),delay(1_000).then(()=>driver.kill('SIGKILL'))]);
    await writeFile('/tmp/v060-native-lifecycle.log',logs);
  }
});
