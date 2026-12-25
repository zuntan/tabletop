import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openTestDesk} from './desk-browser';

test('browser desk context menu preserves multiple selection and pastes at the clicked world position', {timeout:30_000}, async()=>{
  const {page,call,close,errors}=await openTestDesk('browser-context');
  try{
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    await call('desk_execute',{operations:[
      {kind:'grid_update',patch:{enabled:false}},
      {kind:'add',object:{type:'text',id:'left',text:'Left',x:60,y:60,width:140,height:100}},
      {kind:'add',object:{type:'text',id:'right',text:'Right',x:240,y:30,width:140,height:100}},
    ]});
    await call('desk_select',{ids:['left','right']});
    await page.locator('[data-id="left"] .markdown-text').click({button:'right',position:{x:15,y:15}});
    const menu=page.locator('#desktop-context');
    assert.deepEqual(await menu.locator('button').evaluateAll(nodes=>nodes.map(n=>n.dataset.command)),['copy','paste']);
    await menu.locator('[data-command=copy]').click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Left\n\nRight');
    const point=await page.locator('#viewport').evaluate((element:SVGGraphicsElement)=>{
      const r=element.ownerSVGElement!.getBoundingClientRect();
      const x=Math.round(r.right-210),y=Math.round(r.bottom-190);
      const world=new DOMPoint(x,y).matrixTransform(element.getScreenCTM()!.inverse());
      return {x,y,left:world.x,top:world.y};
    });
    await page.mouse.click(point.x,point.y,{button:'right'});
    await menu.locator('[data-command=paste]').click();
    await page.waitForFunction(()=>document.querySelectorAll('#objects > [data-id]').length===4);
    const {objects}=await call('desk_state');
    const clones=objects.filter((o:{id:string})=>!['left','right'].includes(o.id));
    assert.deepEqual(clones.map((o:{x:number;y:number})=>[o.x,o.y]),[[point.left,point.top+30],[point.left+180,point.top]]);
    await page.locator('[data-id="right"] .markdown-text').click({button:'right',position:{x:14,y:12}});
    assert.equal(await page.locator('[data-human-selection]').count(),1);
    await page.keyboard.press('Escape');
    assert.equal(await menu.count(),0);
    assert.equal(await page.locator('[data-human-selection]').count(),1);
    assert.deepEqual(errors,[]);
  }finally{await close();}
});

test('text mode copies the existing Markdown serialization and leaves links, UI and text inputs native', {timeout:30_000},async()=>{
  const {page,call,close,errors}=await openTestDesk('browser-text-context');
  try{
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    await call('desk_execute',{operations:[
      {kind:'add',object:{id:'note',type:'text',text:'Hello [Tabletop](https://example.com/)\n\n- [x] Done',x:100,y:100,width:500,height:250}},
    ]});
    const menu=page.locator('#desktop-context');
    const native=async(selector:string)=>page.locator(selector).first().evaluate(target=>
      target.dispatchEvent(new MouseEvent('contextmenu',{button:2,bubbles:true,cancelable:true})));
    const host=page.locator('[data-id="note"] .markdown-text');
    assert.ok(await native('[data-markdown-link]'));
    assert.ok(await native('#desk-menu'));
    assert.ok(await native('#sidebar input'));
    assert.equal(await menu.count(),0);
    await call('desk_text_select',{action:'mode',id:'note'});
    const rightClick=()=>host.click({button:'right',position:{x:12,y:12}});
    await rightClick();
    assert.deepEqual(await menu.locator('button').evaluateAll(nodes=>nodes.map(n=>n.dataset.command)),['copy','selectAll']);
    assert.ok(await menu.locator('[data-command=copy]').isDisabled());
    await menu.locator('[data-command=selectAll]').click();
    assert.match(await page.evaluate(()=>getSelection()?.toString()??''),/Hello Tabletop/);
    await rightClick();
    await menu.locator('[data-command=copy]').click();
    const copied=await page.evaluate(()=>navigator.clipboard.readText());
    assert.ok(copied.includes('[Tabletop](https://example.com/)')&&copied.includes('[x] Done'),copied);
    assert.equal(await page.locator('#canvas').getAttribute('data-text-selection'),'note');
    assert.ok(await native('[data-markdown-link]'));
    await page.keyboard.press('Escape');
    await host.dblclick();
    assert.ok(await native('[data-inline-text]'));
    assert.equal(await menu.count(),0);
    assert.deepEqual(errors,[]);
  }finally{await close();}
});

test('denied clipboard permission explains keyboard paste without adding anything', {timeout:20_000},async()=>{
  const {page,call,close,errors}=await openTestDesk('browser-denied',`
    Object.defineProperty(navigator,'clipboard',{value:{read:async()=>{throw new DOMException('denied','NotAllowedError')}}});
  `);
  try{
    await page.locator('#canvas').click({button:'right',position:{x:170,y:190}});
    await page.locator('#desktop-context [data-command=paste]').click();
    await page.waitForFunction(()=>document.getElementById('message')?.textContent?.includes('Ctrl+V'));
    assert.equal((await call('desk_summary')).count,0);
    assert.deepEqual(errors,[]);
  }finally{await close();}
});
