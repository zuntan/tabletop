import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {openTestDesk} from './desk-browser';
import {decodeDeskFile} from '../src/desk-file';
import {publishObject} from '../src/object-properties';

type Call=(name:string,args?:Record<string,unknown>)=>Promise<any>;
type Js=(script:string,args?:unknown[])=>Promise<any>;

// The native fixture supplies two assigned tabs for agent A and one for B.
// Start from an actual desktop archive containing both SVG and PNG assets.
export async function verifyDesktopInterop(home:string,path:string,client:Client,a:Call,b:Call,
    first:string,active:string,other:string,js:Js){
  const app:Call=(name,args)=>a(name,{...args,deskId:active});
  const ids=async(call:Call)=>(await call('desk_connections')).desks.map((d:{deskId:string})=>d.deskId).sort();
  assert.deepEqual(await ids(a),[first,active].sort());
  assert.deepEqual(await ids(b),[other]);
  const untouched=await a('desk_state',{deskId:first});
  const separate=await b('desk_state',{deskId:other});
  for(const [call,deskId] of [[b,active],[b,first],[a,other]] as const){
    await assert.rejects(call('desk_state',{deskId}),/not assigned/);
    await assert.rejects(call('desk_execute',{deskId,operations:[{kind:'add',object:{id:'wrong',type:'text'}}]}),/not assigned/);
  }

  const browser=await openTestDesk('desktop-interop');
  try {
    const web=browser.call;
    const schema=(tool:Awaited<ReturnType<Client['listTools']>>['tools'][number])=>({
      fields:Object.keys(tool.inputSchema.properties??{}).sort(),required:[...tool.inputSchema.required??[]].sort(),
    });
    const tools=new Map((await browser.client.listTools()).tools.map(t=>[t.name,schema(t)]));
    let matched=0;
    for(const tool of (await client.listTools()).tools){
      if(!tools.has(tool.name))continue;
      const browserSchema=tools.get(tool.name)!;
      if(tool.name==='desk_pdf'){
        // Desktop may also return an embedded PDF without touching the app filesystem.
        assert.ok(browserSchema.required.includes('path'));
        browserSchema.required=browserSchema.required.filter(field=>field!=='path');
      }
      assert.deepEqual(schema(tool),browserSchema,tool.name);matched++;
    }
    assert.equal(matched,39);
    for(const topic of ['wireloom','mermaid-imitation','card-splitting','rulers','wayfinder','colors']){
      const manual=async(c:Client)=>{
        const r=await c.callTool({name:'desk_help',arguments:{topic}});
        assert.notEqual(r.isError,true,topic);
        return (r.content as {text:string}[])[0].text;
      };
      assert.equal(await manual(client),await manual(browser.client),topic);
    }
    assert.deepEqual(await a('desk_stamp_patterns'),await web('desk_stamp_patterns'));
    const {presets}=await web('desk_prop_list');
    assert.deepEqual(await a('desk_prop_list'),{presets});
    for(const {id} of presets){
      assert.deepEqual(await a('desk_prop_get',{id}),await web('desk_prop_get',{id}),id);
    }
    async function load(call:Call,file:string){
      const {sessionId,revision}=await call('desk_summary');
      return call('desk_load',{path:file,confirm:true,expectedSessionId:sessionId,expectedRevision:revision});
    }
    await load(web,path);
    function normalize({sessionId,deskId,...data}:Record<string,unknown>){return data;}
    const compare=async(name:string,args:Record<string,unknown>={})=>{
      const left=await app(name,args),right=await web(name,args);
      assert.deepEqual(normalize(left),normalize(right),name);
    };
    await compare('desk_state');
    await compare('desk_settings');
    const id='interop-note';
    await compare('desk_execute',{snap:'desk',operations:[
      {kind:'add',object:{id,type:'text',x:113,y:221,width:500,height:320,text:'共有テスト\n\n**Tabletop**'}},
      {kind:'update',id:'picture',patch:{x:600,y:250}},
      {kind:'label_add',id:'interop-pin',seriesId:'series-1',x:19,y:42},
    ]});
    await compare('desk_undo');await compare('desk_state');await compare('desk_redo');
    await compare('desk_select',{ids:[id]});await compare('desk_point',{ids:['picture']});
    await compare('desk_get',{id});await compare('desk_list');await compare('desk_state');
    const appPath=join(home,'app-result.tabletop'),webPath=join(home,'browser-result.tabletop');
    await app('desk_save',{path:appPath});await web('desk_save',{path:webPath});
    const expected=await app('desk_state');
    const left=await decodeDeskFile(await readFile(appPath)),right=await decodeDeskFile(await readFile(webPath));
    assert.deepEqual(left,right);
    assert.deepEqual(left.warnings,[]);
    assert.deepEqual(left.objects.map(publishObject),expected.objects);
    assert.deepEqual(left.settings,expected.settings);
    const saved=await readFile(appPath);
    await assert.rejects(app('desk_save',{path:appPath}),/already exists/i);
    assert.deepEqual(await readFile(appPath),saved);
    assert.deepEqual(await app('desk_state'),expected);

    // Cross-load the outputs. No document IDs, file paths or UI-only selections are reused.
    await load(app,webPath);await load(web,appPath);
    await compare('desk_state');
    assert.deepEqual((await web('desk_state')).objects,expected.objects);
    assert.deepEqual((await app('desk_state')).selection,[]);
    assert.deepEqual(await a('desk_state',{deskId:first}),untouched);
    assert.deepEqual(await b('desk_state',{deskId:other}),separate);
    await load(app,path);
    assert.deepEqual(browser.errors,[]);
  } finally {await browser.close();}

  // Deliver an already consumed reply during the next command. Its serial must
  // neither replace that result nor permit a second take of the previous body.
  await js(`return window.__TAURI__.event.listen('agent-command',({payload})=>{
    if(window.previousDeskRequest!==undefined){
      const id=window.previousDeskRequest;
      window.lateReply=window.__TAURI__.core.invoke('agent_editor_reply',{id,response:{result:{stale:true}}})
        .then(()=>window.__TAURI__.core.invoke('agent_take',{id})).then(()=>false,e=>String(e).includes('expired'));
    }
    window.previousDeskRequest=payload.id;
  }).then(stop=>{window.stopDeskProbe=stop;return true;})`);
  try{
    const before=await app('desk_summary');
    assert.deepEqual(await app('desk_summary'),before);
    assert.equal(await js('return window.lateReply'),true);
  }finally{await js('window.stopDeskProbe();return true');}
}
