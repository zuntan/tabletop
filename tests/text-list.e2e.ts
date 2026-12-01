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
  await call('desk_text_list_set',{action:'set',title:'Review <notes>',items:[entries[1],entries[0]]});
  assert.equal(await page.locator('#sidebar').isVisible(),true);assert.equal(await page.locator('#tab-search').getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('#text-list-search').isVisible(),false);assert.equal(await page.locator('#text-list-heading').textContent(),'Review <notes>');
  assert.deepEqual(await page.locator('.text-list-row').evaluateAll(rows=>rows.map(r=>r.getAttribute('data-card-id'))),['b','a']);
  assert.deepEqual((await call('desk_selection')).ids,['a']);const after=await call('desk_camera_get');assert.equal(after.zoom,before.zoom);assert.equal(after.visibleBounds.x,before.visibleBounds.x);
  assert.equal((await call('desk_summary')).revision,revision);
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{text:'First CHANGED and more'}}]});
  const rejected=await callTestTool(client,{name:'desk_text_list_set',arguments:{action:'set',title:'Do not replace',items:[entries[1],entries[0]]}});
  assert.equal(rejected.isError,true);assert.equal(await page.locator('#text-list-heading').textContent(),'Review <notes>');
  await page.locator('#thinking-mode').click();assert.equal((await call('desk_text_list_read',{ids:['b']})).documents[0].text,'Second target');
  assert.equal((await callTestTool(client,{name:'desk_text_list_set',arguments:{action:'clear'}})).isError,true);await page.locator('#thinking-mode').click();
  await call('desk_text_list_set',{action:'clear'});assert.equal(await page.locator('.text-list-row').count(),0);assert.equal(await page.locator('#text-list-query').isVisible(),true);
  assert.deepEqual((await call('desk_selection')).ids,['a']);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('old rows focus first and select only matching current text; atom and grapheme partial matches remain focus-only',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('text-list-current-range');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'text',text:'Hello TARGET suffix\n\n- [x] Task\n\né',x:100,y:100,width:600,height:500}}]});
  const doc=(await call('desk_text_list_read',{ids:['a']})).documents[0];
  const at=doc.text.indexOf('TARGET');
  await call('desk_text_list_set',{action:'set',title:'Keep this list',items:[{id:'a',start:at,end:at+6,contentToken:doc.contentToken}]});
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
  const saved=await call('desk_save',{path});const summary=await call('desk_summary');
  await call('desk_load',{path:saved.path,confirm:true,expectedSessionId:summary.sessionId,expectedRevision:summary.revision});
  assert.equal(await page.locator('.text-list-row').count(),0);assert.equal(await page.locator('#text-list-query').inputValue(),'');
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
