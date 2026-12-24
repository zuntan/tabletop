import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,appendFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {join} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {desktopProfile,configId,testPort} from './desktop-profile';
import {launchDesktop,desktopBinary,until} from './desktop-webdriver';
import {chooseNative} from './native-menu';

type App=Awaited<ReturnType<typeof launchDesktop>>;
const value=(app:App,selector:string)=>app.js('return document.querySelector(arguments[0]).value',[selector]);
const endpoint=(app:App)=>app.js("return window.__TAURI__.core.invoke('agent_network').then(n=>n.active?.endpoints[0]??'OFF')");
async function input(app:App,selector:string,value:string|number){
  await app.js("const e=document.querySelector(arguments[0]);e.value=arguments[1];e.dispatchEvent(new Event('input'));return true",[selector,value]);
}
async function openSettings(app:App){
  await chooseNative(app.js,'#desk-menu',3);
  await app.at('#listen-address');await app.click('#tabs button:nth-child(5)');
  await until(()=>app.js("return !!document.querySelector('#listen-address').offsetHeight"));
}
async function closeModal(app:App,selector:string){
  await app.click(selector);
  await until(async()=> (await app.wd('/window/handles')).length===1);
  await app.wd('/window',{handle:app.main});await delay(120);
}
async function capture(app:App,id:string){
  if(process.env.TABLETOP_SCREENSHOT_DIR)await writeFile(join(process.env.TABLETOP_SCREENSHOT_DIR,id+'.png'),Buffer.from(await app.wd('/screenshot'),'base64'));
}
async function clientFor(uri:string){
  const c=new Client({name:'TLS test',version:'1'});
  await c.connect(new StdioClientTransport({command:process.env.TABLETOP_MCP_BINARY||desktopBinary!,args:['--mcp','--connect',uri]}));
  return {
    close:()=>c.close(),
    async call(name:string,args:Record<string,unknown>={}){
      const result=await c.callTool({name,arguments:args});
      return JSON.parse((result.content as {text:string}[])[0].text);
    }
  };
}
test('two running apps keep separate listeners and an offline launch can recover without changing defaults',{skip:!desktopBinary,timeout:70000},async()=>{
  const port=await testPort(),profile=await desktopProfile(port);
  const path=join(profile.XDG_CONFIG_HOME,configId,'settings.toml');
  const first=await launchDesktop(profile);
  try{
    const original='tcp://127.0.0.1:'+port;
    await until(async()=>await endpoint(first)===original);
    const second=await launchDesktop(profile);
    try{
      await second.at('#temporary-port');await capture(second,'conflict');
      assert.notEqual(Number(await value(second,'#temporary-port')),port);
      await input(second,'#temporary-port',port);
      await second.click('#actions button.primary');
      await until(()=>second.js("return !!document.querySelector('[role=alert]').textContent"));
      const temporary=Number(await value(second,'#temporary-port'));
      assert.notEqual(temporary,port);
      await closeModal(second,'#actions button.primary');
      await until(async()=>await endpoint(second)==='tcp://127.0.0.1:'+temporary);
      assert.equal(await endpoint(first),original);
      assert.match(await readFile(path,'utf8'),new RegExp('port = '+port));
    }finally{await second.stop();}
    const third=await launchDesktop(profile);
    try{
      await third.at('#start-offline');await closeModal(third,'#start-offline');
      assert.equal(await endpoint(third),'OFF');
      assert.equal(await third.js("return document.querySelector('#desktop-port').textContent"),'OFF');
      await openSettings(third);await capture(third,'offline');
      await third.click('#start-listener');
      await until(async()=> Number(await value(third,'#temporary-port'))!==port);
      const other=await testPort();
      await input(third,'#temporary-port',other);await third.click('#start-listener');
      await until(async()=>await value(third,'#active-endpoint')==='tcp://127.0.0.1:'+other);
      await closeModal(third,'#actions button:not(.primary):not(#reset)');
      assert.equal(await third.js("return document.querySelector('#desktop-port').textContent"),'Port:'+other);
      assert.equal(await endpoint(first),original);
      assert.match(await readFile(path,'utf8'),new RegExp('port = '+port));
    }finally{await third.stop();}
  }finally{await first.stop();}
});

test('TLS approval, pin rotation, loopback restrictions, and next-launch activation',{skip:!desktopBinary,timeout:70000},async()=>{
  const port=await testPort(),profile=await desktopProfile(port);
  const path=join(profile.XDG_CONFIG_HOME,configId,'settings.toml');
  await appendFile(path,'tls = true\n');
  const first=await launchDesktop(profile);
  let initial='',later='',oldCode='';
  try{
    await until(async()=> (initial=await endpoint(first)).startsWith('tls://'));
    assert.match(initial,/^tls:\/\/127\.0\.0\.1:\d+#[a-zA-Z0-9_-]{43}$/);
    assert.ok(await first.js("return !!document.querySelector('#desktop-port svg')"));
    // Exercise the clipboard handlers without overwriting the user's clipboard.
    await first.js("Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copied=value;}}});return true");
    await first.click('#desktop-port');assert.equal(await first.js('return window.copied'),initial);
    const client=await clientFor(initial);
    try{
      assert.equal((await client.call('desk_connection_info')).state,'disconnected');
      const result=await client.call('app_connect',{name:'Network test'});
      assert.equal(result.state,'pending');oldCode=result.code;
      await first.at('#code');
      assert.ok(await first.js("return document.body.innerText.includes('TLS')"));
      await closeModal(first,'#actions button:last-child');
      assert.ok((await client.call('desk_connection_info')).connected);
      await openSettings(first);await capture(first,'network');
      assert.equal(await value(first,'#active-endpoint'),initial);
      await first.js("Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copied=value;}}});return true");
      await first.click('.endpoint-row button');assert.equal(await first.js('return window.copied'),initial);
      await first.click('#listen-tls');
      await input(first,'#listen-address','0.0.0.0');
      assert.ok(await first.js("const e=document.querySelector('#listen-tls');return e.disabled&&e.checked;"));
      await input(first,'#listen-address','::1');
      assert.ok(await first.js("const e=document.querySelector('#listen-tls');return !e.disabled&&!e.checked;"));
      await input(first,'#listen-address','127.0.0.1');
      await first.click('#listen-tls');
      await first.click('#regenerate-certificate');await first.click('dialog button:last-child');
      assert.equal(await first.js("return document.querySelector('.certificate code').textContent"),initial.split('#')[1]);
      await first.click('#regenerate-certificate');await first.click('dialog button:first-child');
      await until(async()=> (later=await first.js("return document.querySelector('.certificate code').textContent"))!==initial.split('#')[1]);
      assert.equal(await value(first,'#active-endpoint'),initial);
      await closeModal(first,'#actions .primary');
      assert.ok((await client.call('desk_connection_info')).connected);
      assert.equal(await endpoint(first),initial);
    }finally{await client.close();}
  }finally{await first.stop();}
  const second=await launchDesktop(profile);
  try{
    const updated=initial.split('#')[0]+'#'+later;
    await until(async()=>await endpoint(second)===updated);
    const client=await clientFor(initial);
    try{
      const failed=await client.call('app_connect');
      assert.equal(failed.state,'disconnected');assert.match(failed.message,/TLS/);
      await client.call('app_connection_set',{uri:updated});
      assert.equal((await client.call('app_connect',{previousCode:oldCode})).connected,false);
      assert.equal((await client.call('app_connect')).state,'pending');
      await second.at('#code');await closeModal(second,'#actions button:last-child');
      assert.ok((await client.call('desk_connection_info')).connected);
    }finally{await client.close();}
  }finally{await second.stop();}
});

test('hand-edited invalid listener settings stay offline until corrected',{skip:!desktopBinary,timeout:40000},async()=>{
  const profile=await desktopProfile(),path=join(profile.XDG_CONFIG_HOME,configId,'settings.toml');
  await appendFile(path,'tls = "typo" # fix in UI\n');
  const app=await launchDesktop(profile);
  try{
    await app.at('#desktop-port');
    await openSettings(app);
    assert.equal(await app.js("return document.querySelector('#current-listener').textContent"),'OFF');
    await closeModal(app,'#actions button.primary');
    assert.match(await readFile(path,'utf8'),/tls = false # fix in UI/);
    assert.equal(await endpoint(app),'OFF');
  }finally{await app.stop();}
});
