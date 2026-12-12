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
    env:{...process.env,TAURI_WEBVIEW_AUTOMATION:'true'},stdio:['ignore','pipe','pipe'],
  });
  let logs='',session='';driver.stdout.on('data',b=>{logs+=String(b);});driver.stderr.on('data',b=>{logs+=String(b);});
  const base=`http://127.0.0.1:${port}`;
  async function wd(path:string,body?:unknown,method=body===undefined?'GET':'POST'):Promise<any>{
    const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10_000)});
    const result=await response.json();if(!response.ok||result.value?.error)throw Error(JSON.stringify(result.value));return result.value;
  }
  const js=(script:string,args:unknown[]=[])=>wd(`/session/${session}/execute/sync`,{script,args});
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
    await js("window.__nativeErrors=[];window.addEventListener('error',e=>__nativeErrors.push(e.message));window.addEventListener('unhandledrejection',e=>__nativeErrors.push(String(e.reason)));document.querySelector('[data-add=text]').click();return true;");
    const content='## Native check\n\n日本語とEnglish\n\n- [x] checked\n- [ ] unchecked';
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
    assert.equal(await js("return document.querySelector('#download-desk').disabled;"),true);
    // A blocked browser-style download must not mark this native document saved.
    await js("document.querySelector('#download-desk').dispatchEvent(new Event('click'));return true;");
    await js("return window.__TAURI__.event.emit('desktop-close-requested').then(()=>true);");
    await until("return !!document.querySelector('#confirm-dialog[open]');");
    await js("document.querySelector('[data-dialog-choice=cancel]').click();return true;");
    assert.equal(await js("return document.querySelector('#confirm-dialog')===null;"),true);
    assert.deepEqual(await js('return window.__nativeErrors;'),[]);
    console.log('Native field Undo/Redo, document Undo/Redo, Japanese/English rendering and screenshot: PASS');
  }finally{
    if(session){try{await js("return window.__TAURI__.core.invoke('desktop_close').then(()=>true);");}catch{}try{await wd(`/session/${session}`,undefined,'DELETE');}catch{}}
    driver.kill();if(driver.exitCode===null)await Promise.race([once(driver,'exit'),delay(1_000).then(()=>driver.kill('SIGKILL'))]);
    await writeFile('/tmp/v060-native-lifecycle.log',logs);
  }
});
