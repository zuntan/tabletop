import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {desktopProfile} from './desktop-profile';
import {launchDesktop,desktopBinary,until} from './desktop-webdriver';

test('native search, object filters and per-desk text selection stay in sync',{skip:!desktopBinary,timeout:120000},async t=>{
 const {js,wd,at,main,click,stop}=await launchDesktop(await desktopProfile());
 const client=new Client({name:'Panel test',version:'1'});
 async function call(name:string,args:Record<string,unknown>={}){
  const result=await client.callTool({name,arguments:args});
  const text=(result.content as {text:string}[])[0].text;
  if(result.isError)throw Error(text);
  return JSON.parse(text);
 }
 const owner=()=>wd('/window',{handle:main});
 const wait=(script:string)=>until(()=>js('return '+script),5000).catch(e=>{throw Error(script,{cause:e});});
 const settled=()=>wait("document.querySelector('#floating-panel-body').getAttribute('aria-busy')!=='true'");
 async function detach(panel:string){
  await owner();
  await js("const s=document.querySelector('[data-panel-placement='+arguments[0]+']');s.value='float';s.dispatchEvent(new Event('change'));return true;",[panel]);
  await at('html[data-panel-window='+panel+']');
  await wait("document.body.dataset.panelReady==='true'");
  await settled();
 }
 try{
  let uri='';
  await until(async()=>!!(uri=await js("return window.__TAURI__.core.invoke('agent_network').then(n=>n.active?.endpoints[0]??'')")));
  await client.connect(new StdioClientTransport({command:process.env.TABLETOP_MCP_BINARY||desktopBinary!,args:['--mcp','--connect',uri]}));
  await call('app_connect');await at('#code');await click('#actions button:last-child');
  await until(async()=> (await wd('/window/handles')).length===1);
  await owner();await until(async()=> (await call('desk_connection_info')).connected);
  const {deskId,sessionId}=await call('desk_open');
  const desk=(name:string,args:Record<string,unknown>={})=>call('desk_'+name,{deskId,...args});
  await desk('execute',{operations:[
   {kind:'add',object:{type:'text',id:'a',text:'Alpha text'}},
   {kind:'add',object:{type:'text',id:'b',text:'Beta text',x:600}}
  ]});
  const {contentToken}=(await desk('text_list_read',{ids:['a']})).documents[0];
  const set=(title:string)=>desk('text_list_set',{action:'set',listNumber:2,title,items:[{id:'a',start:0,end:5,contentToken}]});
  const search=()=>at('html[data-panel-window=search]');
  const inspector=()=>at('html[data-panel-window=inspector]');
  const selected=()=>js("return getSelection().toString()");
  const row=async()=>{
   await search();await wait("!!document.querySelector('.text-list-row:not(:disabled)')");await click('.text-list-row');
   await settled();await owner();await until(async()=>await selected()==='Alpha');
  };
  async function roundTrip(){
   const id='#desk-tab-'+sessionId;
   await click('#desk-tab-new');
   await until(async()=>await js("return document.querySelector(arguments[0]).getAttribute('aria-selected')==='false'",[id]));
   await click(id);
   await until(async()=>await js("return document.querySelector(arguments[0]).getAttribute('aria-selected')==='true'",[id]));
  }
  await t.test('present a list even when the dock is hidden',async()=>{
   await click('.desktop-dock-right .desktop-panel-options');await click('[data-menu-group=search]');
   await click('[data-menu-panel=search][data-menu-action=hide]');
   assert.equal(await js("return document.querySelector('[data-panel=search]').hidden"),true);
   await set('Show hidden');
   assert.equal(await js("return document.querySelector('#text-list-heading').getClientRects().length>0"),true);
  });
  await detach('search');
  await t.test('MCP replacement and clear reach an already active floating view',async()=>{
   await wait("document.querySelector('#text-list-heading').textContent==='Show hidden'");
   await set('New list');
   await wait("document.querySelector('#text-list-heading').textContent==='New list'");
   await desk('text_list_set',{action:'clear',listNumber:2});
   await wait("!document.querySelector('.text-list-row') && document.querySelector('#text-list-heading').hidden");
   await set('Select');
  });
  await detach('inspector');
  await t.test('object selection from a separate window replaces an earlier text selection across tabs',async()=>{
   await row();await inspector();await click('[data-panel-tab="inspector:objects"]');
   await settled();
   await js("[...document.querySelectorAll('.object-row')].find(row=>row.textContent.includes('Beta text')).click();return true;");
   await settled();await owner();assert.deepEqual((await desk('selection')).ids,['b']);
   await roundTrip();
   assert.deepEqual((await desk('selection')).ids,['b']);
   assert.equal(await selected(),'');
  });
  await t.test('clear after changing desks clears only the selection owned by this list',async()=>{
   for(const mode of ['match','keyboard','selectAll']){
    const title='Selection '+mode;
    await set(title);
    await search();await until(()=>js("return document.querySelector('#text-list-heading').textContent===arguments[0]",[title]));
    await row();
    if(mode==='keyboard')await js("const r=getSelection().getRangeAt(0);r.setEnd(r.endContainer,8);return true;");
    if(mode==='selectAll')await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true,cancelable:true}));return true;");
    const text=mode==='match'?'Alpha':mode==='keyboard'?'Alpha te':'Alpha text';
    // WebKit includes a final paragraph break when the whole card is selected.
    assert.equal((await selected()).trimEnd(),text);
    await roundTrip();assert.equal((await selected()).trimEnd(),text);
    await search();await settled();await click('#text-list-clear');await settled();await owner();
    assert.equal((await selected()).trimEnd(),mode==='match'?'':text);
   }
  });
  await t.test('a membership change updates the floating object list without reordering or reselecting',async()=>{
   await owner();await desk('select',{ids:['b']});
   await desk('execute',{operations:[{kind:'add',object:{type:'clip',id:'clip',clipMembers:['a','b']}}]});
   await inspector();
   await wait("document.querySelectorAll('.object-row').length===3");
   await click('#object-filter-clips');await settled();await click('#object-filter-apply');await settled();
   assert.equal(await js("return document.querySelectorAll('.object-row').length"),3);
   await desk('execute',{operations:[{kind:'update',id:'clip',patch:{clipMembers:['b']}}]});
   const revision=(await desk('summary')).revision;
   await until(()=>js("return document.body.dataset.ownerRevision===String(arguments[0])",[revision]));
   assert.equal(await js("return document.querySelectorAll('.object-row').length"),2);
   assert.equal(await js("return document.querySelector('#object-list').textContent.includes('Alpha text')"),false);
  });
  await t.test('only a successful set restores the previously hidden floating search window',async()=>{
   await search();await click('#floating-panel-placement');await click('[data-panel-hide]');
   await owner();
   const hidden=()=>js("return document.querySelector('[data-panel=search]').hidden && document.querySelector('[data-panel-placement=search]').value!=='float'");
   await until(hidden);
   await desk('text_list_set',{action:'clear',listNumber:2});
   await assert.rejects(desk('text_list_set',{action:'set',listNumber:2,title:'Invalid',items:[{id:'a',start:0,end:500,contentToken}]}));
   assert.equal(await hidden(),true);
   await set('Reopened');await search();
   await wait("document.querySelector('#text-list-heading')?.textContent==='Reopened'");
  });
  await t.test('MCP clear resets a focused query after a completed search',async()=>{
   await search();
   await desk('text_list_set',{action:'clear',listNumber:2});
   await wait("document.querySelector('#text-list-query').getClientRects().length>0");
   const query=()=>js("const e=document.querySelector('#text-list-query');return [document.activeElement===e,e.value,e.selectionStart,e.selectionEnd];");
   // Deliver several edits before the first IPC reply, retaining the last caret.
   await js("const e=document.querySelector('#text-list-query');e.focus();for(const word of ['A','Alp','Alpha']){e.value=word;e.dispatchEvent(new Event('input',{bubbles:true}));}e.setSelectionRange(1,3);return true;");
   await settled();assert.deepEqual(await query(),[true,'Alpha',1,3]);
   await js("document.querySelector('#text-list-query').form.requestSubmit();return true;");
   await settled();await wait("document.querySelectorAll('.text-list-row').length===1");
   assert.equal((await desk('text_list_get',{listNumber:2})).lists[0].query,'Alpha');
   await desk('text_list_set',{action:'clear',listNumber:2});
   await wait("!document.querySelector('.text-list-row')");
   assert.deepEqual(await query(),[true,'',0,0]);
  });
  await t.test('typing immediately after Enter targets the new result list without rerunning the search',async()=>{
   for(const [query,next] of [['Alpha','AlphaBeta'],['','Beta']]){
    await search();
    await js("const e=document.querySelector('#text-list-query');e.focus();e.value=arguments[0];e.dispatchEvent(new Event('input',{bubbles:true}));return true;",[query]);
    await settled();
    // Queue the edit in the same event loop turn, before the new ID (or null for an empty search) arrives.
    await js("const e=document.querySelector('#text-list-query');e.form.requestSubmit();e.value=arguments[0];e.dispatchEvent(new Event('input',{bubbles:true}));return true;",[next]);
    await settled();
    const result=(await desk('text_list_get',{listNumber:2})).lists[0];
    assert.equal(result.query,query||null);assert.equal(result.listId===null,!query);
    await owner();assert.equal(await js("return document.querySelector('#text-list-query').value"),next);
    await search();assert.equal(await js("return document.querySelector('#text-list-query').value"),next);
   }
  });
 }finally{await client.close();await stop();}
});
