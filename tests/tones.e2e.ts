import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rm,writeFile} from 'node:fs/promises';
import {Desk} from '../src/model';
import {encodeDeskFile} from '../src/desk-file';
import {openTestDesk} from './desk-browser';
import {callTestTool} from './mcp-call';

test('shared tone palette applies from both controls, stays open, handles mixed selection and transfers file paints',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('tone-palette');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'text',text:'トーンの本文',x:100,y:100,width:500,height:300}},{kind:'add',object:{id:'b',type:'rect',x:700,y:100}},{kind:'add',object:{id:'line',type:'line'}}]});
  await call('desk_select',{ids:['a']});await page.locator('#toolbar-tone').click();
  assert.equal(await page.locator('#tone-palette button').count(),12);
  assert.deepEqual(await page.locator('#tone-palette button').evaluateAll(bs=>bs.map(b=>b.getAttribute('data-tone'))),['none','dots-fine','dots-coarse','stars','triangles','diamonds','hearts','slash','bold','cross','horizontal','vertical']);
  assert.equal(await page.locator('#tone-palette').textContent(),'');
  await page.locator('[data-tone="hearts"][aria-pressed]').click();assert.equal((await call('desk_get',{id:'a'})).tone,'hearts');
  assert.equal(await page.locator('#tone-palette').evaluate(e=>e.matches(':popover-open')),true);
  assert.equal(await page.locator('#properties-tone').getAttribute('data-tone'),'hearts');
  await call('desk_point',{ids:['a']});await call('desk_fit',{durationMs:0});await page.screenshot({path:'/tmp/tabletop-e-palette-light.png'});
  await call('desk_ui_set',{theme:'dark'});await page.screenshot({path:'/tmp/tabletop-e-palette-dark.png'});await call('desk_ui_set',{theme:'light'});
  await page.keyboard.press('Escape');assert.equal(await page.locator('#tone-palette').evaluate(e=>e.matches(':popover-open')),false);
  await page.locator('#properties-tone').click();await page.locator('[data-tone="stars"][aria-pressed]').click();
  assert.equal((await call('desk_get',{id:'a'})).tone,'stars');assert.equal(await page.locator('#toolbar-tone').getAttribute('data-tone'),'stars');
  await page.keyboard.press('Escape');await call('desk_select',{ids:['a','b']});assert.equal(await page.locator('#properties-tone').getAttribute('data-tone'),'mixed');
  await page.locator('#properties-tone').click();await page.locator('[data-tone="dots-coarse"][aria-pressed]').click();assert.equal((await call('desk_get',{id:'b'})).tone,'dots-coarse');
  await page.keyboard.press('Escape');await call('desk_select',{ids:['a','line']});assert.equal(await page.locator('#properties-tone').isVisible(),false);
  await call('desk_select',{ids:['line']});assert.equal(await page.locator('#toolbar-tone').isDisabled(),true);
  await call('desk_select',{ids:[]});await page.locator('#toolbar-tone').click();await page.locator('[data-tone="diamonds"][aria-pressed]').click();await page.keyboard.press('Escape');
  await call('desk_execute',{operations:[{kind:'add',object:{id:'fresh',type:'text'}},{kind:'add',object:{id:'paper',type:'text',x:1030,y:180,width:200,height:160}},{kind:'add',object:{id:'folder',type:'file',x:1000,y:100,width:500,height:400,fileMembers:['paper'],tone:'hearts',fill:'#aabbcc',stroke:'#332211',fillOpacity:.6}}]});assert.equal((await call('desk_get',{id:'fresh'})).tone,'diamonds');
  await call('desk_select',{ids:['folder']});await page.locator('#format-capture-0').click();await call('desk_select',{ids:['b']});await page.locator('#format-apply-0').click();
  const b=await call('desk_get',{id:'b'});assert.equal(b.tone,'hearts');assert.equal(b.fill,'#aabbcc');assert.equal(b.stroke,'#332211');assert.equal(b.fillOpacity,.6);
  await call('desk_undo');assert.equal((await call('desk_get',{id:'b'})).tone,'dots-coarse');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('patterns keep opaque marks above a translucent base and survive resize, transparent paints, QR toggling, cutout transforms and raster/PDF export',{timeout:60_000},async()=>{
 const {page,call,client,close,errors}=await openTestDesk('tone-render');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'text',x:100,y:100,width:240,height:180,text:'',tone:'dots-coarse',fill:'white',stroke:'black',strokeWidth:0,fillOpacity:.5}},{kind:'add',object:{id:'url',type:'link',url:'https://example.com/',tone:'stars'}}]});
  async function pattern(){return page.locator('[data-id="a"] pattern[data-tone-pattern]');}
  assert.equal(await (await pattern()).getAttribute('width'),'22');assert.equal(await (await pattern()).getAttribute('height'),'44');
  const opacity=await page.locator('[data-id="a"] > rect').getAttribute('fill-opacity');assert.equal(opacity,'1');assert.equal(await (await pattern()).locator('rect').getAttribute('fill-opacity'),'0.5');
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{width:400,height:250}}]});assert.equal(await (await pattern()).getAttribute('width'),'22');
  // A standalone clone must resolve its own pattern. Marks stay opaque while the base retains the chosen alpha.
  const pixels=await page.evaluate(async()=>{
   const group=document.querySelector('[data-id="a"]')!.cloneNode(true) as SVGElement;group.removeAttribute('transform');
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('width','400');svg.setAttribute('height','250');svg.append(group);
   const image=new Image();image.src='data:image/svg+xml;base64,'+btoa(new XMLSerializer().serializeToString(svg));await image.decode();
   const canvas=document.createElement('canvas');canvas.width=400;canvas.height=250;const c=canvas.getContext('2d')!;c.drawImage(image,0,0);
   return {dot:[...c.getImageData(5,11,1,1).data],base:[...c.getImageData(11,11,1,1).data]};
  });
  assert.ok(pixels.dot[0]<20);assert.ok(pixels.base[0]>240);assert.equal(pixels.dot[3],255);assert.ok(Math.abs(pixels.base[3]-128)<=1,JSON.stringify(pixels));
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{fillOpacity:0}}]});
  assert.equal(await (await pattern()).locator('rect').getAttribute('fill-opacity'),'0');
  assert.equal(await page.locator('[data-id="a"] > rect').getAttribute('fill-opacity'),'1');
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{fillOpacity:.5}}]});
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{fill:'transparent'}}]});assert.equal(await (await pattern()).locator('rect').getAttribute('fill'),'transparent');
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{stroke:'transparent'}}]});assert.equal(await (await pattern()).locator(':scope > g').getAttribute('fill'),'transparent');
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{fill:'white',stroke:'black'}},{kind:'update',id:'url',patch:{linkDisplay:'qr'}}]});assert.equal(await page.locator('[data-id="url"] pattern[data-tone-pattern]').count(),0);
  await call('desk_execute',{operations:[{kind:'update',id:'url',patch:{linkDisplay:'url'}}]});assert.equal(await page.locator('[data-id="url"] pattern[data-tone-pattern]').count(),1);
  await call('desk_execute',{operations:[{kind:'add',object:{id:'mold',type:'rect',x:150,y:130,width:120,height:100}},{kind:'cutout',id:'a',moldId:'mold'},{kind:'update',id:'a',patch:{width:240}}]});
  const matrix=await (await pattern()).getAttribute('patternTransform');assert.match(matrix??'',/^matrix\(0.5 0 0 1 /);
  await call('desk_point',{ids:['a']});const raster=await callTestTool(client,{name:'desk_raster',arguments:{scale:1}});assert.notEqual(raster.isError,true,JSON.stringify(raster));
  const content=raster.content as {type:string;text?:string;data?:string}[];assert.ok(content.some(c=>c.type==='image'));
  const rasterPixels=await page.evaluate(async src=>{const image=new Image();image.src=src;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0);const p=ctx.getImageData(0,0,c.width,c.height).data;let dots=0;for(let i=0;i<p.length;i+=4)if(p[i]<30&&p[i+1]<30&&p[i+2]<30&&p[i+3]>100)dots++;return dots;},'data:image/png;base64,'+content.find(c=>c.type==='image')!.data);assert.ok(rasterPixels>100);
  const meta=JSON.parse(content[0].text!);if(meta.path)await rm(meta.path,{force:true});
  const pdfPath='/tmp/tabletop-tone-'+Date.now()+'.pdf';const pdf=await call('desk_pdf',{path:pdfPath});assert.ok(pdf.bytes>100);await rm(pdfPath,{force:true});
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('staggered hearts connect across tile edges without clipped lobes',{timeout:30_000},async()=>{
 const {page,call,close}=await openTestDesk('tone-seams');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'seam',type:'rect',width:104,height:104,tone:'hearts',fill:'white',fillOpacity:1,stroke:'black',strokeWidth:0}}]});
  const pixels=await page.evaluate(async()=>{
   const group=document.querySelector('[data-id="seam"]')!.cloneNode(true) as SVGElement;group.removeAttribute('transform');
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('width','104');svg.setAttribute('height','104');svg.append(group);
   const image=new Image();image.src='data:image/svg+xml;base64,'+btoa(new XMLSerializer().serializeToString(svg));await image.decode();
   const canvas=document.createElement('canvas');canvas.width=104;canvas.height=104;const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);
   // These are inside the round lobes on opposite sides of the two staggered rows.
   return [[25,10],[26,10],[51,10],[52,10],[26,36],[25,36]].map(([x,y])=>({x,y,r:ctx.getImageData(x,y,1,1).data[0]}));
  });
  assert.ok(pixels.every(p=>p.r<40),JSON.stringify(pixels));
 }finally{await close();}
});

test('new parts after Undo and future-default LOAD, pin series and desk references work after choosing a tone',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('tone-default-creation');const futurePath='/tmp/tone-future-'+Date.now()+'.tabletop';
 try{
  await page.locator('#toolbar-tone').click();await page.locator('#tone-palette [data-tone="stars"]').click();await page.keyboard.press('Escape');
  await call('desk_undo');assert.equal((await call('desk_settings')).defaults.tone,undefined);
  await page.locator('[data-add="rect"]').click();await page.getByRole('button',{name:'矩形',exact:true}).click();let objects=(await call('desk_state')).objects;assert.equal(objects.at(-1).tone,undefined);
  const current=await page.evaluate(()=>JSON.parse(localStorage.getItem('tabletop.format-styles.v1')!).current);assert.equal(current.tone,undefined);
  await page.locator('#toolbar-tone').click();await page.locator('#tone-palette [data-tone="hearts"]').click();await page.keyboard.press('Escape');
  await call('desk_execute',{operations:[{kind:'series_add',series:{id:'extra',name:'Extra pins'}}]});assert.ok((await call('desk_settings')).series.some((s:any)=>s.id==='extra'));
  await page.locator('#desk-link-options').click();await page.locator('[data-link-choice="desk"]').click();await page.locator('#add-desk-link').click();await page.getByRole('textbox',{name:'机ファイルのパス',exact:true}).fill('/tmp/tone-reference.tabletop');await page.locator('[data-dialog-choice="accept"]').click();
  await page.locator('.inline-editor').waitFor();await page.keyboard.press('Enter');
  objects=(await call('desk_state')).objects;const ref=objects.find((o:any)=>o.deskPath==='/tmp/tone-reference.tabletop');assert.ok(ref);assert.equal(ref.tone,undefined);
  const future=new Desk(),settings=future.settingsSnapshot();settings.defaults.tone='future-preset';future.replaceDocument({objects:[],settings});await writeFile(futurePath,await encodeDeskFile(future));
  const summary=await call('desk_summary');await call('desk_load',{path:futurePath,confirm:true,expectedSessionId:summary.sessionId,expectedRevision:summary.revision});
  await page.locator('[data-add="rect"]').click();await page.getByRole('button',{name:'矩形',exact:true}).click();objects=(await call('desk_state')).objects;assert.equal(objects.length,1);assert.equal(objects[0].tone,undefined);assert.equal((await call('desk_settings')).defaults.tone,'future-preset');
  assert.deepEqual(errors,[]);
 }finally{await close();await rm(futurePath,{force:true});}
});
