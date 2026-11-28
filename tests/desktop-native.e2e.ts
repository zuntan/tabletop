import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {decodeDeskFile} from '../src/desk-file';
import {openTestDesk} from './desk-browser';

// Uses the OS WebKitGTK webview, not a Chromium substitute. Driver may be externally managed.
test('native Desktop shares MCP schemas, saves without MCP, survives adapter restart and exchanges browser desks',{
  timeout:120_000,skip:!process.env.TABLETOP_DESKTOP_WEBDRIVER,
},async()=>{
  const driver=process.env.TABLETOP_DESKTOP_WEBDRIVER!;
  async function wd(path:string,body?:unknown,method=body===undefined?'GET':'POST'):Promise<any>{
    const response=await fetch(driver+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    const value=(await response.json()).value;
    if(!response.ok||value?.error)throw Error(JSON.stringify(value));return value;
  }
  let session=process.env.TABLETOP_DESKTOP_SESSION;
  if(!session){assert.ok(process.env.TABLETOP_DESKTOP_BINARY);session=(await wd('/session',{capabilities:{alwaysMatch:{'webkitgtk:browserOptions':{binary:process.env.TABLETOP_DESKTOP_BINARY}}}})).sessionId;}
  const script=<T=any>(code:string,args:unknown[]=[]):Promise<T>=>wd(`/session/${session}/execute/sync`,{script:code,args});
  async function until(code:string){const deadline=Date.now()+15000;while(!await script(code)){if(Date.now()>deadline)throw Error('Native condition timed out: '+code);await new Promise(r=>setTimeout(r,50));}}
  let client:Client|undefined,transport:StdioClientTransport|undefined;
  async function connect(){
    transport=new StdioClientTransport({command:process.execPath,args:['--import','tsx','src/server.ts','--desktop'],cwd:process.cwd(),env:{...process.env,TABLETOP_DESKTOP_CONNECTION:process.env.TABLETOP_DESKTOP_CONNECTION!},stderr:'pipe'});
    client=new Client({name:'desktop-native-test',version:'1.0.0'});await client.connect(transport);
  }
  let deskId='';
  async function call(name:string,args:Record<string,unknown>={}){
    const raw=await client!.callTool({name,arguments:name==='desk_connections'?args:{deskId,...args}});
    assert.notEqual(raw.isError,true,JSON.stringify(raw));return JSON.parse((raw.content as {text:string}[])[0].text);
  }
  const folder=await mkdtemp(join(tmpdir(),'tabletop-native-roundtrip-')),path=join(folder,'native.tabletop');
  try{
    await until("return document.querySelector('#connection')?.textContent==='Desktop ready'");
    assert.equal(await script('return document.documentElement.dataset.appMode'),'desktop');
    assert.equal(await script("return document.querySelectorAll('#objects > [data-id]').length"),0);
    await connect();
    deskId=(await call('desk_connections')).desks[0].deskId;
    const desktopTools=(await client!.listTools()).tools;
    assert.ok(!desktopTools.some(t=>t.name==='desk_browser_open'));
    assert.ok(!desktopTools.some(t=>t.name==='desk_pairing_open'));
    const svg='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="45" fill="orange"/></svg>').toString('base64');
    await call('desk_execute',{snap:'exact',operations:[
      {kind:'add',object:{id:'native-text',type:'text',x:96,y:96,width:672,height:432,text:'# アプリ版の試作\n\nRustの専用窓で、日本語のカードを編集します。\n\n- [x] AI接続前から使える\n- [ ] 保存・再接続を確認',fill:'#effcf4'}},
      {kind:'add',object:{id:'native-wireloom',type:'wireloom',x:864,y:96,width:576,height:432,wireloomSource:'window "試作":\n  panel:\n    text "専用窓で日本語を表示します" width=180\n    checkbox "準備完了" checked label-right'}},
      {kind:'add',object:{id:'native-svg',type:'svg',text:'保存する画像',x:96,y:624,width:300,height:300,src:svg}},
    ]});
    await until("return !!document.querySelector('[data-id=\"native-wireloom\"][data-wireloom-status=\"ready\"]')");
    assert.ok((await call('desk_asset_read',{id:'native-wireloom'})).svg.includes('準備完了'));
    // Human save uses Rust file IO and the common TypeScript ZIP format.
    await script("document.querySelector('#file-menu').click();document.querySelector('#save-desk-as').click();return true");
    await until("return !!document.querySelector('#confirm-dialog input')");
    await script("document.querySelector('#confirm-dialog input').value=arguments[0];document.querySelector('[data-dialog-choice=\"accept\"]').click();return true",[path]);
    await until("return !document.querySelector('#confirm-dialog')");
    const deadline=Date.now()+5000;let bytes:Buffer|undefined;
    while(!bytes){try{bytes=await readFile(path);}catch{if(Date.now()>deadline)throw Error('Native save failed');await new Promise(r=>setTimeout(r,50));}}
    assert.equal((await decodeDeskFile(bytes)).objects.length,3);
    await client!.close();await transport!.close();client=undefined;transport=undefined;
    // Editing still works after the agent-side process exits.
    await script("document.querySelector('[data-add=\"text\"]').click();return true");
    await until("return !!document.querySelector('[data-inline-text]')");
    await script("const e=document.querySelector('[data-inline-text]');e.value='MCPを終了しても編集できます';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));return true");
    await until("return !document.querySelector('[data-inline-text]')");
    await connect();assert.equal((await call('desk_connections')).desks[0].deskId,deskId);
    assert.equal((await call('desk_list')).objects.length,4);
    // An unsaved close is intercepted; cancel keeps the same desk.
    await script("return window.__TAURI__.window.getCurrentWindow().close().then(()=>true)");
    await until("return !!document.querySelector('#confirm-dialog')");
    await script("document.querySelector('[data-dialog-choice=\"cancel\"]').click();return true");
    assert.equal((await call('desk_summary')).count,4);
    await call('desk_save',{path,overwrite:true});
    const browser=await openTestDesk('desktop-roundtrip');
    try{
      const tools=(await browser.client.listTools()).tools;
      for(const name of ['desk_execute','desk_get','desk_text_select','desk_save','desk_load']){
        assert.deepEqual(desktopTools.find(t=>t.name===name)!.inputSchema,tools.find(t=>t.name===name)!.inputSchema,name+' schema shared');
      }
      const empty=await browser.call('desk_summary');
      await browser.call('desk_load',{path,confirm:true,expectedSessionId:empty.sessionId,expectedRevision:empty.revision});
      assert.equal((await browser.call('desk_list')).objects.length,4);
      await browser.call('desk_execute',{operations:[{kind:'update',id:'native-text',patch:{text:'ブラウザ版からアプリ版へ戻しました'}}]});
      const browserPath=join(folder,'browser.tabletop');await browser.call('desk_save',{path:browserPath});
      const before=await call('desk_summary');await call('desk_load',{path:browserPath,confirm:true,expectedSessionId:before.sessionId,expectedRevision:before.revision});
      assert.equal((await call('desk_get',{id:'native-text'})).text,'ブラウザ版からアプリ版へ戻しました');
      assert.equal((await call('desk_get',{id:'native-svg'})).src,svg);
    }finally{await browser.close();}
    await call('desk_save',{path,overwrite:true});
    const png=await wd(`/session/${session}/screenshot`);await writeFile(join(folder,'native.png'),Buffer.from(png,'base64'));
    console.log(JSON.stringify({native:'WebKitGTK',backend:process.env.GDK_BACKEND,schemas:'shared',mcpRestart:'passed',files:'browser roundtrip passed',closeCancel:'passed',artifacts:folder}));
  }finally{
    await client?.close();await transport?.close();
    await wd(`/session/${session}`,undefined,'DELETE').catch(()=>{});
  }
});
