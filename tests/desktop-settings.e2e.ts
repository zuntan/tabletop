import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {chooseNative} from './native-menu';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const binary=process.env.TABLETOP_DESKTOP_BINARY;
async function port(){
 const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');
 const n=(s.address() as {port:number}).port;await new Promise<void>(resolve=>s.close(()=>resolve()));return n;
}
test('app settings, desk defaults, About, agent approval, assignment and isolation',{skip:!binary,timeout:90000},async()=>{
 const driverPort=await port(),home=await mkdtemp(join(tmpdir(),'tabletop-settings-'));
 const driver=spawn('WebKitWebDriver',['--host=127.0.0.1','--port='+driverPort],{env:{...process.env,XDG_DATA_HOME:home,XDG_CONFIG_HOME:home,TAURI_WEBVIEW_AUTOMATION:'true'},stdio:'ignore'});
 let session='',main='';
 const clients:Client[]=[];
 async function wd(path:string,body?:unknown,method=body===undefined?'GET':'POST'):Promise<any>{
  const res=await fetch('http://127.0.0.1:'+driverPort+session+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const json=await res.json();if(json.value?.error)throw Error(JSON.stringify(json.value));return json.value;
 }
 const js=(script:string,args:unknown[]=[])=>wd('/execute/sync',{script,args});
 const click=(s:string)=>js('document.querySelector(arguments[0]).click();return true;',[s]);
 async function until(check:()=>Promise<unknown>){
  for(let i=0;i<120;i++){if(await check())return;await delay(50);}
  throw Error('Timeout '+check+' '+await js('return document.body.innerText.slice(-420)'));
 }
 async function modal(index?:number){
  if(index!==undefined)await chooseNative(js,'#desk-menu',index);
  await until(async()=> (await wd('/window/handles')).length===2);
  const handle=(await wd('/window/handles')).find((h:string)=>h!==main);
  await wd('/window',{handle});await until(()=>js("return !!document.querySelector('#actions button')"));
 }
 async function back(selector:string){
  await click(selector);await until(async()=> (await wd('/window/handles')).length===1);
  await wd('/window',{handle:main});await delay(120);
 }
 try{
  await until(()=>wd('/status').catch(()=>false));
  session='/session/'+(await wd('/session',{capabilities:{alwaysMatch:{'webkitgtk:browserOptions':{binary}}}})).sessionId;
  main=await wd('/window');await until(()=>js("return !!document.querySelector('#desktop-ai')"));
  assert.ok(await js("return Math.abs(document.querySelector('#workspace').getBoundingClientRect().bottom-document.querySelector('#desk-tabs').getBoundingClientRect().top)<1;"));
  await modal(3);
  const font='input[placeholder="Noto Sans JP, Meiryo"]';
  await js("let f=document.querySelector(arguments[0]);f.value='monospace';f.dispatchEvent(new Event('input'));return true;",[font]);
  await back('#actions button:not(.primary):not(#reset)');
  const appPort=await port();
  await modal(3);
  assert.equal(await js("return document.querySelector(arguments[0]).value",[font]),'');
  await js("document.querySelector('#listen-port').value=arguments[0];return true;",[appPort]);
  await click('#tabs button:nth-child(3)');
  await js("let e=document.querySelector('#grid-interval');e.value='72';e.dispatchEvent(new Event('change'));return true;");
  await back('#actions .primary');
  await modal(2);await click('#tabs button:nth-child(2)');
  const interval=()=>js("return document.querySelector('#grid-interval').value");
  assert.equal(await interval(),'96');
  await click('#reset');await click('dialog button:first-child');assert.equal(await interval(),'72');
  await back('#actions button:not(.primary):not(#reset)');
  await modal(2);await click('#tabs button:nth-child(2)');assert.equal(await interval(),'96');
  await back('#actions .primary');await click('#desk-tab-new');
  await modal(2);await click('#tabs button:nth-child(2)');assert.equal(await interval(),'72');
  await back('#actions .primary');
  await modal(6);assert.ok(await js("return document.querySelector('.about-desk-artwork').naturalWidth>0;"));
  await click('#tabs button:nth-child(2)');assert.ok(await js("return document.querySelector('.about-links').offsetHeight>0;"));
  await back('#actions button');
  async function agent(){
   const c=new Client({name:'test',version:'1'});clients.push(c);
   await c.connect(new StdioClientTransport({command:binary!,args:['--mcp','--connect','tcp://127.0.0.1:'+appPort]}));
   return async(name:string,args:Record<string,unknown>={})=>{
    const result=await c.callTool({name,arguments:args});
    const text=(result.content as {text:string}[])[0].text;
    if(result.isError && name!=='app_connect')throw Error(text);
    return JSON.parse(text);
   };
  }
  const a=await agent(),b=await agent();
  const first=await a('app_connect',{name:'Test'});assert.equal(first.state,'pending');
  await modal();assert.equal(await js("return document.querySelector('#code').textContent"),first.code);
  assert.equal((await b('app_connect')).state,'BUSY');
  await assert.rejects(a('desk_summary',{deskId:'not-assigned'}),/approval required/i);
  await back('#actions button:last-child');
  assert.equal((await a('desk_connection_info')).connected,true);
  assert.deepEqual((await a('desk_connections')).desks,[]);
  await chooseNative(js,'#desktop-ai',1);assert.equal((await a('desk_connections')).desks.length,1);
  const second=await b('app_connect',{name:'Test'});assert.notEqual(second.code,first.code);
  await modal();await back('#actions button:last-child');
  assert.deepEqual((await b('desk_connections')).desks,[]);
  const [assigned]=(await a('desk_connections')).desks;
  assert.deepEqual(Object.keys(assigned).sort(),['deskId','name']);
  const target={deskId:assigned.deskId};
  const initial=await a('desk_summary',target);
  assert.equal(initial.count,0);
  const edit={...target,expectedRevision:initial.revision,operations:[{kind:'add',object:{type:'text',id:'mcp-note',text:'Assigned desk'}}]};
  await assert.rejects(b('desk_summary',target),/not assigned/);
  await assert.rejects(b('desk_execute',edit),/not assigned/);
  await modal(4);
  await assert.rejects(a('desk_execute',edit),/busy/i);
  await back('#actions button');
  const added=await a('desk_execute',edit);
  assert.equal(added.count,1);assert.equal(added.revision,initial.revision+1);
  assert.equal(added.canUndo,true);
  await assert.rejects(a('desk_execute',edit),/revision conflict/i);
  const desk=(name:string,input:Record<string,unknown>={})=>a('desk_'+name,{...target,...input});
  const id='mcp-note',ids=[id];
  await desk('select',{ids});await desk('point',{ids});
  assert.deepEqual((await desk('selection')).aiPointing,ids);
  assert.equal((await desk('text_measure',{ids})).measurements[0].status,'measured');
  const read=await desk('text_selection_read',{id});
  await desk('text_select',{action:'range',id,start:0,end:8,contentToken:read.contentToken});
  assert.equal(await js("return window.getSelection().toString()"),'Assigned');
  await desk('text_select',{action:'clear'});
  const doc=(await desk('text_list_read',{ids})).documents[0];
  const list=await desk('text_list_set',{action:'set',listNumber:2,title:'Review',items:[{id,start:0,end:8,contentToken:doc.contentToken}]});
  assert.ok(list.listId);
  await desk('select',{ids});await desk('point',{ids});
  await desk('fit',{durationMs:0});
  await desk('camera_move',{center:{x:123,y:456},zoom:0.75,durationMs:0});
  const camera=await desk('camera_get');assert.equal(camera.zoom,0.75);
  await click('.desk-tab-select');
  const foreground=()=>js("return document.querySelector('.desk-tab-select[aria-selected=true]').id");
  const active=await foreground();assert.notEqual(active,'desk-tab-'+initial.sessionId);
  assert.equal((await desk('summary')).revision,added.revision);
  assert.equal((await desk('list')).objects[0].id,id);
  assert.equal((await desk('get',{id})).text,'Assigned desk');
  assert.equal((await desk('context')).sessionId,initial.sessionId);
  assert.deepEqual((await desk('state')).selection,ids);
  assert.deepEqual((await desk('selection')).aiPointing,ids);
  assert.equal((await desk('settings')).grid.interval,72);
  assert.equal((await desk('changes',{sinceRevision:initial.revision})).changes.length,1);
  await assert.rejects(a('desk_execute',{...edit,expectedRevision:undefined}),/not active/);
  await assert.rejects(desk('camera_get'),/not active/);
  await assert.rejects(desk('undo'),/not active/);
  assert.equal(await foreground(),active);
  assert.equal(await js("return document.querySelector('#objects').textContent.includes('Assigned desk')"),false);
  await click('#desk-tab-'+initial.sessionId);
  assert.equal((await desk('text_list_get')).lists[1].listId,list.listId);
  assert.deepEqual((await desk('selection')).ids,ids);
  assert.equal((await desk('camera_get')).zoom,camera.zoom);
  await desk('text_list_set',{action:'clear',listNumber:2});
  await desk('lock',{locked:true});assert.equal((await desk('get',{id})).locked,true);
  await desk('undo');
  await desk('execute',{operations:[{kind:'update',id,patch:{text:'Updated'}}]});
  assert.equal((await desk('get',{id})).text,'Updated');
  await desk('execute',{operations:[{kind:'delete',id}]});
  assert.equal((await desk('undo')).count,1);
  assert.equal((await desk('redo')).count,0);
  await desk('undo');await desk('undo');
  assert.equal((await desk('get',{id})).text,'Assigned desk');
  await click('#undo');
  const undone=await a('desk_summary',target);
  assert.equal(undone.count,0);assert.equal(undone.canRedo,true);
  await desk('execute',{snap:'exact',operations:[
   {kind:'series_add',series:{id:'test-pins',name:'Pins',width:100,height:120}},
   {kind:'add',object:{id:'road',type:'line',x:0,y:0,x2:300,y2:0}},
  ]});
  const fitted=await desk('pin_fit',{seriesIds:['test-pins']});
  assert.equal(fitted.frames[0].seriesId,'test-pins');
  assert.equal((await desk('wayfinder_start',{lineId:'road',from:'start'})).status,'started');
  await desk('undo');await desk('undo');
  await chooseNative(js,'#desktop-ai',2);
  await assert.rejects(a('desk_summary',target),/not assigned/);
  assert.equal((await b('desk_summary',target)).count,0);
  await modal(4);await click('.row button');await back('dialog button:first-child');
  assert.equal((await a('desk_connection_info')).connected,false);
  assert.equal((await b('desk_connection_info')).connected,true);
  await modal(4);
  await clients.pop()!.close();
  await until(()=>js("return !document.querySelector('.row')"));
  await back('#actions button');
 }finally{
  for(const c of clients)await c.close();
  if(session){await wd('/window',{handle:main}).catch(()=>{});await js("return window.__TAURI__.core.invoke('desktop_close')").catch(()=>{});await wd('',undefined,'DELETE').catch(()=>{});}
  driver.kill();await rm(home,{recursive:true,force:true});
 }
});
