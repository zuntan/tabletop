import {createServer} from 'node:http';
import {once} from 'node:events';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Page} from 'playwright';
import {openTestDesk} from './desk-browser';
import {callTestTool} from './mcp-call';

async function fixture(page:Page){return page.evaluate(()=>{
 const canvas=document.createElement('canvas');canvas.width=800;canvas.height=600;const c=canvas.getContext('2d')!,d=c.createImageData(800,600);
 for(let y=0;y<600;y++)for(let x=0;x<800;x++){const i=(y*800+x)*4;d.data[i]=x%256;d.data[i+1]=y%256;d.data[i+2]=(x+y)%256;d.data[i+3]=x<10&&y<10?0:255;}c.putImageData(d,0,0);return canvas.toDataURL('image/png');
});}
async function open(page:Page){await page.locator('#image-trim').click();await page.waitForFunction(()=>{const b=document.querySelector<HTMLButtonElement>('#image-trim-apply');return !!b&&!b.disabled;});}
async function crop(page:Page,a:{x:number;y:number},b:{x:number;y:number},square=false){
 const el=page.locator('#image-trim-surface'),rect=await el.boundingBox();assert.ok(rect);
 const view=JSON.parse((await el.getAttribute('data-view'))!),zoom=Number(await el.getAttribute('data-zoom'));
 if(square)await page.keyboard.down('Control');await page.mouse.move(rect.x+view.x+a.x*zoom,rect.y+view.y+a.y*zoom);await page.mouse.down();await page.mouse.move(rect.x+view.x+b.x*zoom,rect.y+view.y+b.y*zoom,{steps:5});await page.mouse.up();if(square)await page.keyboard.up('Control');
}
async function pixels(page:Page,src:string){return page.evaluate(async src=>{const i=new Image();i.src=src;await i.decode();const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const g=c.getContext('2d')!;g.drawImage(i,0,0);return{width:c.width,height:c.height,first:[...g.getImageData(0,0,1,1).data]};},src);}

test('repeated pixel trims keep local Undo separate, create exact PNG pixels in one desk history action',{timeout:60_000},async()=>{
 const {page,call,client,close,errors}=await openTestDesk('image-trim-repeat');
 try{
  const src=await fixture(page);await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'image',src,text:'Original',x:100,y:100,width:200,height:184}}]});await call('desk_select',{ids:['a']});const before=await call('desk_summary');await open(page);
  const blocked=await callTestTool(client,{name:'desk_execute',arguments:{operations:[{kind:'delete',id:'a'}]}});assert.equal(blocked.isError,true);assert.match(JSON.stringify(blocked),/Human confirmation/);
  await crop(page,{x:20,y:30},{x:420,y:330});assert.equal(await page.locator('#image-trim-apply').getAttribute('data-action'),'execute');await page.screenshot({path:'/tmp/tabletop-image-trim-selection.png'});await page.locator('#image-trim-apply').click();
  assert.deepEqual(JSON.parse((await page.locator('#image-trim-surface').getAttribute('data-crop'))!),{x:20,y:30,width:400,height:300});assert.equal((await call('desk_summary')).revision,before.revision);
  await crop(page,{x:10,y:20},{x:210,y:120});await page.keyboard.press('Enter');assert.equal(await page.locator('#image-trim-size').textContent(),'200 × 100 px');
  await page.keyboard.press('Control+z');assert.equal(await page.locator('#image-trim-size').textContent(),'400 × 300 px');assert.equal((await call('desk_summary')).revision,before.revision);await page.keyboard.press('Control+Shift+z');
  await page.screenshot({path:'/tmp/tabletop-image-trim-editor.png'});await page.locator('#image-trim-apply').click();await page.locator('#image-trim-editor').waitFor({state:'detached'});
  const state=await call('desk_state');assert.equal(state.revision,before.revision+1);const created=state.objects.find((o:any)=>o.id!=='a');assert.ok(created);assert.equal(created.width,50);assert.equal(created.height,59);assert.equal(created.x,324);assert.equal((await call('desk_get',{id:'a'})).src,src);
  assert.deepEqual(await pixels(page,created.src),{width:200,height:100,first:[30,50,80,255]});await call('desk_undo');assert.equal((await call('desk_summary')).count,1);await call('desk_redo');assert.equal((await call('desk_summary')).count,2);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('Ctrl squares, pan/zoom and Escape cancel leave the desk untouched; no-op confirm copies full resolution',{timeout:45_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('image-trim-cancel');
 try{
  const src=await fixture(page);await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'image',src,width:200,height:184}}]});await call('desk_select',{ids:['a']});const before=await call('desk_summary');await open(page);
  await crop(page,{x:100,y:100},{x:350,y:250},true);let s=JSON.parse((await page.locator('#image-trim-surface').getAttribute('data-selection'))!);assert.equal(s.width,150);assert.equal(s.height,150);
  const surface=page.locator('#image-trim-surface'),box=await surface.boundingBox();assert.ok(box);const z=Number(await surface.getAttribute('data-zoom'));await page.mouse.move(box.x+200,box.y+150);await page.mouse.wheel(0,-200);assert.ok(Number(await surface.getAttribute('data-zoom'))>z);
  await page.mouse.down({button:'middle'});await page.mouse.move(box.x+250,box.y+180);await page.mouse.up({button:'middle'});assert.deepEqual(JSON.parse((await surface.getAttribute('data-selection'))!),s);
  await page.keyboard.press('Escape');assert.equal(await surface.getAttribute('data-selection'),'');assert.equal(await page.locator('#image-trim-editor').isVisible(),true);await page.keyboard.press('Escape');await page.locator('#image-trim-editor').waitFor({state:'detached'});assert.equal((await call('desk_summary')).revision,before.revision);
  await open(page);await page.locator('#image-trim-apply').click();await page.locator('#image-trim-editor').waitFor({state:'detached'});const objects=(await call('desk_state')).objects;assert.deepEqual(await pixels(page,objects.find((o:any)=>o.id!=='a').src),{width:800,height:600,first:[0,0,0,0]});assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('replacement keeps ID, bindings and clip membership while locks/files allow copies only; cutout history excluded',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('image-trim-replace');
 try{
  const src=await fixture(page);await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'image',src,width:200,height:184,x:100,y:100}},{kind:'add',object:{id:'clip',type:'clip',clipMembers:['a']}},{kind:'add',object:{id:'line',type:'line',x:0,y:0,x2:100,y2:100,endBinding:{objectId:'a',anchor:'right'}}}]});await call('desk_select',{ids:['a']});await open(page);await page.locator('#image-trim-replace').check();await crop(page,{x:100,y:100},{x:500,y:400});await page.locator('#image-trim-apply').click();await page.locator('#image-trim-apply').click();await page.locator('#image-trim-editor').waitFor({state:'detached'});
  const a=await call('desk_get',{id:'a'});assert.equal(a.x,100);assert.equal(a.y,100);assert.equal(a.width,100);assert.equal(a.height,109);assert.deepEqual((await call('desk_get',{id:'clip'})).clipMembers,['a']);assert.equal((await call('desk_get',{id:'line'})).endBinding.objectId,'a');
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{locked:true}}]});await open(page);assert.equal(await page.locator('#image-trim-replace').isDisabled(),true);await page.locator('#image-trim-cancel').click();
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{locked:false}},{kind:'delete',id:'clip'},{kind:'add',object:{id:'file',type:'file',x:50,y:20,width:600,height:600,fileMembers:['a']}}]});await open(page);assert.equal(await page.locator('#image-trim-replace').isDisabled(),true);await page.locator('#image-trim-cancel').click();
  await call('desk_execute',{operations:[{kind:'delete',id:'file'},{kind:'add',object:{id:'mold',type:'rect',x:100,y:134,width:80,height:60}},{kind:'cutout',id:'a',moldId:'mold'}]});assert.equal(await page.locator('#image-trim').isDisabled(),true);assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('external CORS sources trim successfully; denied sources and oversize PNG keep the editor and desk unchanged',{timeout:60_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('image-trim-failures');const server=createServer();
 try{
  const src=await fixture(page),bytes=Buffer.from(src.split(',')[1],'base64');
  server.on('request',(req,res)=>{res.setHeader('Content-Type','image/png');if(req.url==='/allowed.png')res.setHeader('Access-Control-Allow-Origin','*');res.end(bytes);});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+(server.address() as any).port;
  await call('desk_execute',{operations:[{kind:'add',object:{id:'allowed',type:'image',src:base+'/allowed.png',width:200,height:184}},{kind:'add',object:{id:'denied',type:'image',src:base+'/denied.png',width:200,height:184}}]});
  await call('desk_select',{ids:['denied']});const before=await call('desk_summary');await page.locator('#image-trim').click();await page.locator('#image-trim-status.error').waitFor();assert.equal(await page.locator('#image-trim-apply').isDisabled(),true);await page.locator('#image-trim-cancel').click();assert.equal((await call('desk_summary')).revision,before.revision);
  await call('desk_select',{ids:['allowed']});await open(page);
  await page.evaluate(()=>{const original=HTMLCanvasElement.prototype.toBlob;(window as any).__trimToBlob=original;HTMLCanvasElement.prototype.toBlob=function(callback){callback(new Blob([new Uint8Array(10_000_001)],{type:'image/png'}));};});
  await page.locator('#image-trim-apply').click();await page.locator('#image-trim-status.error').waitFor();assert.equal(await page.locator('#image-trim-editor').isVisible(),true);assert.equal((await call('desk_summary')).revision,before.revision);
  await page.evaluate(()=>{HTMLCanvasElement.prototype.toBlob=(window as any).__trimToBlob;});await crop(page,{x:0,y:0},{x:80,y:60});await page.locator('#image-trim-apply').click();await page.locator('#image-trim-apply').click();await page.locator('#image-trim-editor').waitFor({state:'detached'});
  const created=(await call('desk_state')).objects.find((o:any)=>!['allowed','denied'].includes(o.id));assert.deepEqual(await pixels(page,created.src),{width:80,height:60,first:[0,0,0,0]});assert.deepEqual(errors,[]);
 }finally{await close();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test('tiny selection uses the closest handle and out-of-range copy keeps the editor open',{timeout:45_000},async()=>{
 const {page,call,close}=await openTestDesk('image-trim-handles');
 try{
  const src=await fixture(page);await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'image',src,x:1_000_000,width:200,height:184}}]});await call('desk_select',{ids:['a']});const before=await call('desk_summary');await open(page);
  await crop(page,{x:100,y:100},{x:108,y:200});await crop(page,{x:104,y:100},{x:104,y:80});assert.deepEqual(JSON.parse((await page.locator('#image-trim-surface').getAttribute('data-selection'))!),{x:100,y:80,width:8,height:120});
  await page.locator('#image-trim-apply').click();await page.locator('#image-trim-apply').click();await page.locator('#image-trim-status.error').waitFor();assert.equal(await page.locator('#image-trim-editor').isVisible(),true);assert.equal((await call('desk_summary')).revision,before.revision);
  await page.locator('#image-trim-replace').check();await page.locator('#image-trim-apply').click();await page.locator('#image-trim-editor').waitFor({state:'detached'});assert.equal((await call('desk_summary')).count,1);assert.equal((await call('desk_get',{id:'a'})).x,1_000_000);
 }finally{await close();}
});

test('oversize input metadata is rejected before explicit bitmap decoding',{timeout:30_000},async()=>{
 const {page,call,close}=await openTestDesk('image-trim-input-limit');
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'image',src:await fixture(page),width:200,height:184}}]});await call('desk_select',{ids:['a']});
  await page.evaluate(()=>{(window as any).__trimDecoderCalls=0;const RealImage=window.Image,realBitmap=window.createImageBitmap;(window as any).__restoreTrim=()=>{window.Image=RealImage;window.createImageBitmap=realBitmap;};
   window.Image=function(){const fake:any={naturalWidth:12000,naturalHeight:12000,decode(){(window as any).__trimDecoderCalls++;throw Error('Unexpected decode');}};Object.defineProperty(fake,'src',{set(){queueMicrotask(()=>fake.onload?.());}});return fake;} as any;
   window.createImageBitmap=(async()=>{(window as any).__trimDecoderCalls++;throw Error('Unexpected bitmap decode');}) as any;
  });
  await page.locator('#image-trim').click();await page.locator('#image-trim-status.error').waitFor();assert.match(await page.locator('#image-trim-status').textContent()??'',/大きすぎ/);assert.equal(await page.evaluate(()=>(window as any).__trimDecoderCalls),0);
  await page.locator('#image-trim-cancel').click();await page.evaluate(()=>(window as any).__restoreTrim());
 }finally{await close();}
});

test('English dark editor keeps the animation default frame for both preview and PNG output',{timeout:40_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('image-trim-en',undefined,undefined,'en-US');
 try{
  await call('desk_ui_set',{theme:'dark'});await call('desk_execute',{operations:[{kind:'add',object:{id:'a',type:'image',src:await fixture(page),width:200,height:184}}]});await call('desk_select',{ids:['a']});assert.equal(await page.locator('#image-trim').getAttribute('aria-label'),'Trim');await open(page);assert.equal(await page.locator('#image-trim-apply').textContent(),'Confirm');await page.screenshot({path:'/tmp/tabletop-image-trim-dark-en.png'});await page.locator('#image-trim-cancel').click();
  const gif='data:image/gif;base64,R0lGODlhAgACAPAAAP8AAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQABQAAACH/C0ltYWdlTWFnaWNrDmdhbW1hPTAuNDU0NTQ1ACwAAAAAAgACAAACAoRRACH5BAAFAAAAIf8LSW1hZ2VNYWdpY2sOZ2FtbWE9MC40NTQ1NDUALAAAAAACAAIAgAAA/wAAAAIChFEAOw==';
  await call('desk_execute',{operations:[{kind:'update',id:'a',patch:{src:gif}}]});await page.waitForTimeout(150);await open(page);
  const pixel=await page.locator('#image-trim-surface').evaluate(el=>{const c=el as HTMLCanvasElement;return [...c.getContext('2d')!.getImageData(c.width/2,c.height/2,1,1).data];});assert.deepEqual(pixel,[255,0,0,255]);await page.locator('#image-trim-apply').click();await page.locator('#image-trim-editor').waitFor({state:'detached'});const copy=(await call('desk_state')).objects.find((o:any)=>o.id!=='a');assert.deepEqual(await pixels(page,copy.src),{width:2,height:2,first:[255,0,0,255]});assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('keyboard resizing across the image header refreshes trim and natural dimensions', {timeout:30_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('image-trim-keyboard');
 try{
  const src=await fixture(page);
  await call('desk_execute',{operations:[34,35].map((height,i)=>({kind:'add',object:{
   id:'photo'+i,type:'image',src,width:200,height,x:240*i,y:100,
  }}))});
  const trim=page.locator('#image-trim');
  const info=async()=> (await call('desk_get',{id:'photo0'})).imageGeometry;
  await call('desk_select',{ids:['photo1']});
  assert.equal(await trim.isEnabled(),true);
  await page.keyboard.press('Alt+Shift+ArrowUp');
  const afterShrink=await trim.isEnabled();
  assert.equal(await page.locator('[data-id="photo1"] image').count(),0);

  await call('desk_select',{ids:['photo0']});
  assert.equal(await trim.isEnabled(),false);
  assert.equal((await info()).status,'not-displayed');
  await page.keyboard.press('Alt+Shift+ArrowDown');
  assert.equal(await page.locator('[data-id="photo0"] image').count(),1);
  const afterGrow=await trim.isEnabled();
  let geometry=await info();
  for(let i=0;i<50&&geometry.status==='loading';i++){await page.waitForTimeout(40);geometry=await info();}
  assert.deepEqual({afterShrink,afterGrow,status:geometry.status},{afterShrink:false,afterGrow:true,status:'ready'});
  assert.deepEqual(geometry.natural,{width:800,height:600});
  await open(page);await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});
