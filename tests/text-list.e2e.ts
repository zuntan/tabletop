import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openTestDesk} from './desk-browser';
import {callTestTool} from './mcp-call';
import type {Page} from 'playwright';
import {rm} from 'node:fs/promises';

async function search(page:Page,query:string){
 await page.locator('#tab-search').click();await page.locator('#text-list-query').fill(query);await page.locator('#text-list-query').press('Enter');
 await page.waitForFunction(()=>document.querySelector('#text-list-notice')?.textContent!=='検索中…');
}
async function selection(page:Page,id:string,text:string){
 await page.waitForFunction(({id,text})=>document.querySelector('#canvas')?.getAttribute('data-text-selection')===id&&getSelection()?.toString()===text,{id,text});
}
const row=(page:Page,id:string)=>page.locator(`.text-list-row[data-card-id="${id}"]`);

test('manual search uses displayed Markdown and diagram sources, compact highlighted rows and normal object-list order',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('text-list-search');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'a',type:'text',text:'API alpha.\n\nAnother api here.',x:0,y:0,width:400,height:300}},
   {kind:'add',object:{id:'b',type:'text',text:'[API label](https://secret.example/) **end**',x:500,y:0,width:400,height:300}},
   {kind:'add',object:{id:'m',type:'mermaid',mermaidSource:'flowchart LR\n A[API] --> B[done]',x:0,y:500,width:400,height:300}},
   {kind:'add',object:{id:'w',type:'wireloom',wireloomSource:'window "UI":\n  panel:\n    button "API"',x:500,y:500,width:400,height:300}},
  ]});
  await page.locator('#tab-search').click();await page.locator('#text-list-query').fill('api');assert.equal(await page.locator('.text-list-row').count(),0);
  await page.locator('#text-list-query').press('Enter');await page.waitForFunction(()=>document.querySelectorAll('.text-list-row').length===5);
  assert.deepEqual(await page.locator('.text-list-row').evaluateAll(rows=>rows.map(r=>r.getAttribute('data-card-id'))),['w','m','b','a','a']);
  assert.deepEqual(await row(page,'a').locator('mark').allTextContents(),['API','api']);
  assert.equal(await page.locator('.text-list-id').first().getAttribute('title'),'w');
  const before=await call('desk_state');
  await row(page,'a').first().click();await selection(page,'a','API');
  const copied=await page.evaluate(()=>{const data=new DataTransfer();window.dispatchEvent(new ClipboardEvent('copy',{clipboardData:data,bubbles:true,cancelable:true}));return data.getData('text/plain');});assert.equal(copied,'API');
  await row(page,'m').click();assert.deepEqual((await call('desk_selection')).ids,['m']);
  await page.waitForTimeout(950);assert.equal(await page.locator('#canvas').getAttribute('data-text-selection'),null);
  assert.equal((await call('desk_summary')).revision,before.revision);assert.deepEqual((await call('desk_state')).objects,before.objects);
  await search(page,'secret.example');assert.equal(await page.locator('.text-list-row').count(),0);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('AI list presentation is atomic, opens Search without selecting or panning, and retains supplied order',{timeout:60_000},async()=>{
 const {page,call,client,close,errors}=await openTestDesk('text-list-present');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'a',type:'text',text:'First target and more',x:0,y:0,width:400,height:300}},
   {kind:'add',object:{id:'b',type:'text',text:'Second target',x:1200,y:0,width:400,height:300}},
  ]});
  const read=await call('desk_text_list_read',{ids:['a','b']});assert.equal(read.documents[0].offsetUnit,'utf16');
  const entries=read.documents.map((d:any)=>({id:d.id,start:d.text.indexOf('target'),end:d.text.indexOf('target')+6,contentToken:d.contentToken}));
  await call('desk_select',{ids:['a']});await page.locator('#tab-properties').click();await page.locator('#sidebar-toggle').click();
  const before=await call('desk_camera_get'),revision=(await call('desk_summary')).revision;
  await call('desk_text_list_set',{action:'set',listNumber:1,title:'Review <notes>',items:[entries[1],entries[0]]});
  assert.equal(await page.locator('#sidebar').isVisible(),true);assert.equal(await page.locator('#tab-search').getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('#text-list-search').isVisible(),false);assert.equal(await page.locator('#text-list-heading').textContent(),'Review <notes>');
  assert.deepEqual(await page.locator('.text-list-row').evaluateAll(rows=>rows.map(r=>r.getAttribute('data-card-id'))),['b','a']);
  assert.deepEqual((await call('desk_selection')).ids,['a']);const after=await call('desk_camera_get');assert.equal(after.zoom,before.zoom);assert.equal(after.visibleBounds.x,before.visibleBounds.x);
  assert.equal((await call('desk_summary')).revision,revision);
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{text:'First CHANGED and more'}}]});
  const rejected=await callTestTool(client,{name:'desk_text_list_set',arguments:{action:'set',listNumber:1,title:'Do not replace',items:[entries[1],entries[0]]}});
  assert.equal(rejected.isError,true);assert.equal(await page.locator('#text-list-heading').textContent(),'Review <notes>');
  await page.locator('#thinking-mode').click();assert.equal((await call('desk_text_list_read',{ids:['b']})).documents[0].text,'Second target');
  assert.equal((await callTestTool(client,{name:'desk_text_list_set',arguments:{action:'clear',listNumber:1}})).isError,true);await page.locator('#thinking-mode').click();
  await call('desk_text_list_set',{action:'clear',listNumber:1});assert.equal(await page.locator('.text-list-row').count(),0);assert.equal(await page.locator('#text-list-query').isVisible(),true);
  assert.deepEqual((await call('desk_selection')).ids,['a']);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('old rows focus first and select only matching current text; atom and grapheme partial matches remain focus-only',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('text-list-current-range');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'text',text:'Hello TARGET suffix\n\n- [x] Task\n\né',x:100,y:100,width:600,height:500}}]});
  const doc=(await call('desk_text_list_read',{ids:['a']})).documents[0];
  const at=doc.text.indexOf('TARGET');
  await call('desk_text_list_set',{action:'set',listNumber:1,title:'Keep this list',items:[{id:'a',start:at,end:at+6,contentToken:doc.contentToken}]});
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{text:'Hello TARGET different suffix\n\n- [x] Task\n\né'}}]});
  await row(page,'a').click();await selection(page,'a','TARGET');
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{text:'A much longer prefix TARGET'}}]});
  await row(page,'a').click();await page.waitForTimeout(950);assert.deepEqual((await call('desk_selection')).ids,['a']);assert.equal(await page.locator('#canvas').getAttribute('data-text-selection'),null);
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{text:'- [x] Task\n\né'}}]});
  await page.locator('#text-list-clear').click();await search(page,'x');assert.equal(await row(page,'a').count(),1);
  await row(page,'a').click();await page.waitForTimeout(950);assert.equal(await page.locator('#canvas').getAttribute('data-text-selection'),null);
  await search(page,'e');assert.equal(await row(page,'a').count(),1);await row(page,'a').click();await page.waitForTimeout(950);assert.equal(await page.locator('#canvas').getAttribute('data-text-selection'),null);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('deletion disables snapshot rows, normal Undo restores them, document replacement and its Undo clear the list',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('text-list-document');const path='/tmp/text-list-document-'+Date.now()+'.tabletop';
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'text',text:'Find this target',x:0,y:0,width:400,height:300}}]});
  await search(page,'target');assert.equal(await row(page,'a').count(),1);
  await call('desk_execute',{operations:[{kind:'delete',id:'a'}]});assert.equal(await row(page,'a').isDisabled(),true);assert.equal(await row(page,'a').locator('.text-list-kind').textContent(),'削除済み');
  await call('desk_undo');assert.equal(await row(page,'a').isEnabled(),true);await row(page,'a').click();await selection(page,'a','target');
  const read=(await call('desk_text_list_read',{ids:['a']})).documents[0];
  for(const listNumber of [2,3])await call('desk_text_list_set',{action:'set',listNumber,title:'Also clear this',items:[{id:'a',start:0,end:4,contentToken:read.contentToken}]});
  const saved=await call('desk_save',{path});const summary=await call('desk_summary');
  await call('desk_load',{path:saved.path,confirm:true,expectedSessionId:summary.sessionId,expectedRevision:summary.revision});
  assert.equal(await page.locator('.text-list-row').count(),0);assert.equal(await page.locator('#text-list-query').inputValue(),'');
  assert.ok((await call('desk_text_list_get')).lists.every((l:any)=>l.listId===null));
  await search(page,'target');assert.equal(await row(page,'a').count(),1);await call('desk_undo');assert.equal(await page.locator('.text-list-row').count(),0);
  assert.deepEqual(errors,[]);
 }finally{await close();await rm(path,{force:true});}
});

test('search limits, empty searches and rapid row changes keep one current selection; Clear retains the last card',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('text-list-limits');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'many',type:'text',text:'target '.repeat(201),x:0,y:0,width:600,height:600}},
   {kind:'add',object:{id:'far',type:'text',text:'A target here',x:10000,y:5000,width:600,height:500}},
  ]});
  await search(page,'target');assert.equal(await page.locator('.text-list-row').count(),200);assert.match(await page.locator('#text-list-notice').textContent()??'',/200/);
  await row(page,'many').first().click();await row(page,'far').click();await selection(page,'far','target');
  await page.waitForTimeout(1000);assert.equal(await page.locator('#canvas').getAttribute('data-text-selection'),'far');assert.equal(await page.locator('.text-list-row[aria-current="true"]').getAttribute('data-card-id'),'far');
  await page.locator('#text-list-clear').click();assert.equal(await page.locator('#canvas').getAttribute('data-text-selection'),null);assert.deepEqual((await call('desk_selection')).ids,['far']);
  await search(page,'');assert.equal(await page.locator('.text-list-row').count(),0);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('English Search tab and compact results fit a narrow viewport',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('text-list-english',undefined,undefined,'en-US');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a-long-object-id-for-the-small-upper-label',type:'text',text:'Before TARGET after',x:0,y:0}}]});
  await page.locator('#tab-search').click();assert.equal(await page.locator('#tab-search').textContent(),'Search');
  await page.locator('#text-list-query').fill('target');await page.locator('#text-list-search button').click();assert.equal(await page.locator('.text-list-row').count(),1);
  await page.screenshot({path:'/tmp/tabletop-d-search-desktop.png'});
  await row(page,'a-long-object-id-for-the-small-upper-label').click();await selection(page,'a-long-object-id-for-the-small-upper-label','TARGET');
  await call('desk_ui_set',{theme:'dark'});
  assert.equal(await page.locator('.text-list-row[aria-current="true"]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(23, 44, 70)');
  await page.screenshot({path:'/tmp/tabletop-d-search-dark.png'});await call('desk_ui_set',{theme:'light'});
  await page.setViewportSize({width:390,height:900});
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth,{},{timeout:3000});
  const sizes=await page.locator('.text-list-row').evaluateAll(rows=>rows.map(row=>({height:row.getBoundingClientRect().height,overflow:row.scrollWidth>row.clientWidth+1})));
  assert.ok(sizes.every(s=>s.height<100&&!s.overflow));await page.screenshot({path:'/tmp/tabletop-d-search-english.png'});assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('oversized text-list reads explain how to reduce the request before the envelope limit',{timeout:30_000},async()=>{
 const {page,call,client,close,errors}=await openTestDesk('text-list-size');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'large',type:'mermaid',mermaidSource:'flowchart LR\n A[ok]\n%%'+ 'x'.repeat(99_970)}}]});
  const before=await call('desk_summary');
  assert.equal((await call('desk_text_list_read',{ids:['large']})).documents.length,1);
  const result=await client.callTool({name:'desk_text_list_read',arguments:{deskId:await page.locator('#desk-id').textContent(),ids:Array(110).fill('large')}});
  assert.equal(result.isError,true);assert.match(JSON.stringify(result),/read fewer cards/);
  assert.equal((await call('desk_summary')).revision,before.revision);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('three shared lists retain executed queries, IDs and selection independently while reads leave the view intact',{timeout:60_000},async()=>{
 const {page,call,client,close,errors}=await openTestDesk('text-list-shared');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'text',text:'Alpha target. Another target.',x:0,y:0,width:600,height:300}}]});
  const revision=(await call('desk_summary')).revision;
  await search(page,'target');
  assert.deepEqual(await page.locator('.text-list-number').allTextContents(),['1.','2.']);
  const first=(await call('desk_text_list_get',{listNumber:1})).lists[0];
  assert.equal(first.query,'target');assert.equal(first.count,2);assert.equal(first.createdRevision,revision);assert.ok(first.listId);
  await page.locator('#text-list-query').fill('not executed');
  assert.equal((await call('desk_text_list_get',{listNumber:1})).lists[0].query,'target');
  await page.locator('#text-list-tab-2').click();await search(page,'no match');
  const second=(await call('desk_text_list_get',{listNumber:2})).lists[0];assert.ok(second.listId);assert.equal(second.count,0);assert.notEqual(second.listId,first.listId);
  await page.locator('#text-list-tab-1').click();assert.equal(await page.locator('#text-list-query').inputValue(),'not executed');assert.equal(await page.locator('.text-list-row').count(),2);
  const doc=(await call('desk_text_list_read',{ids:['a']})).documents[0],at=doc.text.indexOf('target');
  const entry={id:'a',start:at,end:at+6,contentToken:doc.contentToken};
  const camera=await call('desk_camera_get'),selectionBefore=await call('desk_selection');
  const set=await call('desk_text_list_set',{action:'set',listNumber:3,title:'Shortlist',items:[entry]});
  assert.equal(set.listNumber,3);assert.ok(set.listId);assert.equal(set.createdRevision,revision);
  assert.equal(await page.locator('#text-list-tab-3').getAttribute('aria-selected'),'true');
  assert.deepEqual((await call('desk_selection')).ids,selectionBefore.ids);
  const all=await call('desk_text_list_get');assert.equal(all.activeListNumber,3);assert.equal(all.lists.length,3);
  assert.equal(all.lists[0].listId,first.listId);assert.equal(all.lists[1].listId,second.listId);assert.equal(all.lists[2].listId,set.listId);
  assert.equal(all.lists[2].mode,'custom');assert.equal(all.lists[2].title,'Shortlist');assert.equal(all.lists[2].query,null);
  assert.equal(all.lists[2].items[0].status,'valid');assert.equal(all.lists[2].items[0].number,1);
  const after=await call('desk_camera_get');assert.equal(after.zoom,camera.zoom);assert.equal(after.visibleBounds.x,camera.visibleBounds.x);
  await row(page,'a').click();await selection(page,'a','target');
  await call('desk_text_list_set',{action:'clear',listNumber:2});
  assert.equal(await page.locator('#text-list-tab-3').getAttribute('aria-selected'),'true');await selection(page,'a','target');
  const selected=await call('desk_text_list_get');assert.equal(selected.lists[2].selectedNumber,1);assert.equal(selected.lists[1].listId,null);
  await page.locator('#thinking-mode').click();assert.equal((await call('desk_text_list_get')).lists[0].query,'target');
  const blocked=await callTestTool(client,{name:'desk_text_list_set',arguments:{action:'clear',listNumber:1}});assert.equal(blocked.isError,true);await page.locator('#thinking-mode').click();
  const missing=await callTestTool(client,{name:'desk_text_list_set',arguments:{action:'clear'}});assert.equal(missing.isError,true);
  assert.equal((await call('desk_text_list_get',{listNumber:1})).lists[0].listId,first.listId);
  await call('desk_text_list_set',{action:'set',listNumber:2,title:'Empty but used',items:[]});
  const empty=(await call('desk_text_list_get',{listNumber:2})).lists[0];assert.ok(empty.listId);assert.equal(empty.count,0);assert.equal(empty.title,'Empty but used');
  await call('desk_text_list_set',{action:'clear',listNumber:2});await search(page,'');
  const cleared=(await call('desk_text_list_get',{listNumber:2})).lists[0];assert.equal(cleared.listId,null);assert.equal(cleared.createdRevision,null);
  assert.equal((await call('desk_summary')).revision,revision);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('list snapshots validate the full range and original kind, and failed replacements preserve every slot',{timeout:60_000},async()=>{
 const {page,call,client,close,errors}=await openTestDesk('text-list-snapshots');
 try{
  const text='target '+ 'a'.repeat(120)+' end';
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'text',text,x:0,y:0,width:600,height:300}}]});
  const doc=(await call('desk_text_list_read',{ids:['a']})).documents[0];
  await call('desk_text_list_set',{action:'set',listNumber:1,title:'Whole range',items:[{id:'a',start:0,end:doc.length,contentToken:doc.contentToken}]});
  const initial=(await call('desk_text_list_get',{listNumber:1})).lists[0];
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{text:text.slice(0,-1)+'X'}}]});
  const changed=(await call('desk_text_list_get',{listNumber:1})).lists[0];
  assert.equal(changed.listId,initial.listId);assert.equal(changed.createdRevision,initial.createdRevision);assert.equal(changed.items[0].status,'changed');
  assert.deepEqual(changed.items[0].snippet,initial.items[0].snippet);
  await page.locator('#text-list-tab-3').click();const before=await call('desk_text_list_get');
  const failed=await callTestTool(client,{name:'desk_text_list_set',arguments:{action:'set',listNumber:2,title:'Must not appear',items:[{id:'a',start:0,end:6,contentToken:doc.contentToken}]}});
  assert.equal(failed.isError,true);assert.deepEqual(await call('desk_text_list_get'),before);
  await call('desk_execute',{operations:[{kind:'delete',id:'a'}]});
  assert.equal((await call('desk_text_list_get',{listNumber:1})).lists[0].items[0].status,'deleted');
  await call('desk_undo');assert.equal((await call('desk_text_list_get',{listNumber:1})).lists[0].items[0].status,'changed');
  await call('desk_undo');assert.equal((await call('desk_text_list_get',{listNumber:1})).lists[0].items[0].status,'valid');
  await call('desk_execute',{operations:[{kind:'delete',id:'a'},{kind:'add',object:{id:'a',type:'mermaid',mermaidSource:doc.text}}]});
  assert.equal((await call('desk_text_list_get',{listNumber:1})).lists[0].items[0].status,'changed');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('search completion stays in its starting slot and clearing cancels an older yielded search',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('text-list-async');
 try{
  await call('desk_execute',{operations:Array.from({length:40},(_,i)=>({kind:'add',object:{id:'a'+i,type:'text',text:'card '+i+' '+ 'x'.repeat(6000),x:i*700,y:0,width:600,height:200}}))});
  await page.locator('#tab-search').click();
  const yielded=await page.evaluate(()=>{
   const input=document.querySelector<HTMLInputElement>('#text-list-query')!;input.value='no match';input.dispatchEvent(new Event('input'));
   document.querySelector<HTMLFormElement>('#text-list-search')!.requestSubmit();
   const searching=document.querySelector('#text-list-notice')!.textContent==='検索中…';
   document.querySelector<HTMLButtonElement>('#text-list-tab-2')!.click();return searching;
  });assert.equal(yielded,true);
  let state:any;for(let i=0;i<100;i++){state=await call('desk_text_list_get');if(!state.lists[0].searching)break;await page.waitForTimeout(10);}
  assert.equal(state.activeListNumber,2);assert.equal(state.lists[0].query,'no match');assert.ok(state.lists[0].listId);assert.equal(state.lists[1].listId,null);
  await page.locator('#text-list-tab-1').click();
  await page.evaluate(()=>{
   const input=document.querySelector<HTMLInputElement>('#text-list-query')!;input.value='another missing';input.dispatchEvent(new Event('input'));
   document.querySelector<HTMLFormElement>('#text-list-search')!.requestSubmit();document.querySelector<HTMLButtonElement>('#text-list-clear')!.click();
  });await page.waitForTimeout(300);
  assert.equal((await call('desk_text_list_get',{listNumber:1})).lists[0].listId,null);assert.equal(await page.locator('#text-list-query').inputValue(),'');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('reading all 600 snapshot rows does not issue or evict source-read tokens',{timeout:60_000},async()=>{
 const {call,close,errors}=await openTestDesk('text-list-all-slots');
 try{
  await call('desk_execute',{operations:Array.from({length:600},(_,i)=>({kind:'add',object:{id:'item-'+i,type:'text',text:'target',x:(i%20)*200,y:Math.floor(i/20)*100,width:180,height:90}}))});
  for(let listNumber=1;listNumber<=3;listNumber++){
   const ids=Array.from({length:200},(_,i)=>'item-'+((listNumber-1)*200+i));
   const docs=(await call('desk_text_list_read',{ids})).documents;
   await call('desk_text_list_set',{action:'set',listNumber,title:'Batch '+listNumber,items:docs.map((d:any)=>({id:d.id,start:0,end:6,contentToken:d.contentToken}))});
  }
  const doc=(await call('desk_text_list_read',{ids:['item-0']})).documents[0];
  const all=await call('desk_text_list_get');assert.equal(all.lists.reduce((n:number,l:any)=>n+l.items.length,0),600);
  assert.ok(all.lists.every((l:any)=>l.items.every((i:any)=>i.status==='valid')));
  const updated=await call('desk_text_list_set',{action:'set',listNumber:1,title:'Token retained',items:[{id:'item-0',start:0,end:6,contentToken:doc.contentToken}]});assert.equal(updated.count,1);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('clearing another slot preserves a pending flight, while presenting another list prevents late text activation',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('text-list-navigation-owner');
 try{
  await call('desk_execute',{operations:[
   {kind:'add',object:{id:'near',type:'text',text:'target near',x:0,y:0,width:400,height:300}},
   {kind:'add',object:{id:'far',type:'text',text:'target far',x:10000,y:5000,width:400,height:300}},
  ]});
  await search(page,'target');
  await row(page,'far').evaluate(el=>(el as HTMLButtonElement).click());
  await call('desk_text_list_set',{action:'clear',listNumber:2});
  await selection(page,'far','target');
  await row(page,'near').evaluate(el=>(el as HTMLButtonElement).click());
  await call('desk_text_list_set',{action:'set',listNumber:3,title:'Do not activate an old row',items:[]});
  await page.waitForTimeout(950);
  assert.equal(await page.locator('#canvas').getAttribute('data-text-selection'),null);
  assert.equal((await call('desk_text_list_get')).activeListNumber,3);
  await page.locator('#text-list-tab-3').focus();await page.keyboard.press('Home');
  assert.equal(await page.locator('#text-list-tab-1').getAttribute('aria-selected'),'true');
  assert.equal((await call('desk_text_list_get',{listNumber:1})).lists[0].selectedNumber,2);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});
