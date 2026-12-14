import {test} from 'node:test';import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {createDesktopFloating} from '../src/desktop-floating';import {Desk} from '../src/model';import {initialSettings} from '../src/settings';
import type {PanelRequest,PanelStamp} from '../src/desktop-panel-protocol';

test('floating handshake waits for listeners and retired/stale windows cannot edit',{timeout:5000},async()=>{
 const listeners=new Map<string,(event:{payload:any})=>void>(),calls:{command:string;args:any}[]=[];
 const previousWindow=(globalThis as any).window,previousDocument=(globalThis as any).document;
 (globalThis as any).window={__TAURI__:{core:{invoke:async(command:string,args:any)=>{calls.push({command,args});if(command==='desktop_panel_close')listeners.get('desktop-panel-closed')?.({payload:{panel:args.panel,instance:args.instance}});return{};}},event:{listen:async(event:string,handler:(event:{payload:any})=>void)=>{listeners.set(event,handler);return()=>{};}}}};
 (globalThis as any).document={documentElement:{lang:'en'}};
 const desk=new Desk(initialSettings());let selection='[]',applied=0,docked=0;
 const owner=createDesktopFloating({stamp:()=>({session:desk.sessionId,generation:desk.documentGeneration,epoch:0,revision:desk.revision,selection}),
  packet:()=>({language:'en',theme:'light',scene:[],selected:[],settings:desk.settingsSnapshot(),series:desk.listSettings(),formatMemory:{current:{},slots:[null,null,null]},stampMemory:{last:{designId:'done_ja',dated:false},dated:false},stickerMemory:{last:{kind:'append',column:1,color:'#ef4444',shape:'circle'},repeated:false},chosenSeries:'series-1',seriesOpen:false,filter:{apply:false,categories:[]},inspectorPresentation:{fitVisible:false,fitDisabled:false,propertiesEmpty:false,url:null},point:{x:0,y:0},history:[],search:null,inspectorTab:'properties',ready:true,grid:true,pinVisibility:'all',pointed:false}),ready:()=>true,
  apply:()=>{applied++;},hidden:()=>{},floated:()=>{},docked:()=>{docked++;},edge:()=> 'right',report:error=>{throw error;}});
 const emit=(event:string,payload:any)=>listeners.get(event)!({payload});
 const publish=()=>calls.filter(call=>call.command==='desktop_panel_publish');
 async function reply(id:string){for(let i=0;i<100;i++){const result=calls.find(call=>call.command==='desktop_panel_reply'&&call.args.id===id);if(result)return result.args.result;await delay(5);}throw Error('Reply was not sent');}
 try{
  await owner.start();await owner.open('tools');const instance=calls.find(call=>call.command==='desktop_panel_open')!.args.instance;
  await delay(70);assert.equal(publish().length,0,'Do not consume an initial snapshot before the renderer subscribes');
  emit('desktop-panel-ready',{panel:'tools',instance});await delay(1);assert.equal(publish().length,1);
  const stamp:PanelStamp=publish()[0].args.payload.stamp;
  emit('desktop-panel-ready',{panel:'tools',instance});await delay(1);assert.equal(publish().length,2,'Ready forces a complete initial snapshot, even when unchanged');
  selection='["a"]';owner.refresh();selection='[]';owner.refresh();
  const request=(id:string,stamp:PanelStamp,action:PanelRequest['action'],deadline=Date.now()+1000)=>emit('desktop-panel-request',{panel:'tools',instance,id,deadline,stamp,action});
  request('stale',stamp,{kind:'tool',name:'undo'});assert.equal((await reply('stale')).ok,false);assert.equal(applied,0,'A → B → A must invalidate an earlier selection');
  await delay(70);const current=publish().at(-1)!.args.payload.stamp;
  request('expired',current,{kind:'tool',name:'undo'},Date.now()-1);assert.equal((await reply('expired')).ok,false);assert.equal(applied,0);
  request('edit',current,{kind:'editing',value:true});assert.equal((await reply('edit')).ok,true);assert.equal(owner.blocked(),true);
  await owner.dock('tools','left');assert.equal(owner.blocked(),false);assert.equal(docked,1);
  await owner.open('tools');emit('desktop-panel-request',{panel:'tools',instance,id:'old-window',deadline:Date.now()+1000,stamp:current,action:{kind:'tool',name:'undo'}});
  await delay(10);assert.equal(applied,0);assert.equal(calls.some(call=>call.command==='desktop_panel_reply'&&call.args.id==='old-window'),false);
  await owner.dock('tools','right');
  await owner.open('inspector');await owner.open('alignment');
  const opened=(panel:string)=>calls.filter(c=>c.command==='desktop_panel_open'&&c.args.members.includes(panel)).at(-1)!.args;
  for(const panel of ['inspector','alignment'])emit('desktop-panel-ready',{panel,instance:opened(panel).instance});
  await delay(60);
  const send=(id:string,panel:string,action:PanelRequest['action'])=>{const state=publish().filter(c=>c.args.panel===panel).at(-1)!.args.payload;emit('desktop-panel-request',{panel,instance:state.instance,id,deadline:Date.now()+1000,stamp:state.stamp,action});};
  send('alignment-draft','alignment',{kind:'editing',value:true});assert.equal((await reply('alignment-draft')).ok,true);
  send('busy-group','inspector',{kind:'group',target:'alignment'});assert.equal((await reply('busy-group')).ok,false,'A sibling draft must prevent regrouping');
  send('alignment-release','alignment',{kind:'editing',value:false});assert.equal((await reply('alignment-release')).ok,true);
  send('group','inspector',{kind:'group',target:'alignment'});await delay(30);
  const joined=opened('inspector');assert.deepEqual(joined.members,['inspector','alignment']);
  for(const panel of joined.members)emit('desktop-panel-ready',{panel,instance:joined.instance});await delay(1);
  assert.equal(owner.has('alignment'),true);assert.equal(owner.has('inspector'),true);
  await owner.dock('inspector','left');assert.equal(owner.has('inspector'),false);assert.equal(owner.has('alignment'),true,'Returning one member must recreate the remaining group');

 }finally{for(const panel of ['tools','inspector','alignment','search'] as const)if(owner.has(panel))await owner.dock(panel,'right');(globalThis as any).window=previousWindow;(globalThis as any).document=previousDocument;}
});
