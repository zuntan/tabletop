import assert from 'node:assert/strict';
import test from 'node:test';
import {desktopProfile} from './desktop-profile';
import {desktopBinary,launchDesktop,until} from './desktop-webdriver';

// This test takes ownership of the OS clipboard. Run it inside a private display.
test('desktop clipboard transfers styled parts between tabs and preserves independent Undo',{
  timeout:90000,skip:!desktopBinary||process.env.TABLETOP_ISOLATED_CLIPBOARD!=='1',
},async()=>{
  const {js,click,wd,stop}=await launchDesktop(await desktopProfile());
  const keys=(key:string)=>wd('/actions',{actions:[{type:'key',id:'keyboard',actions:[
    {type:'keyDown',value:'\uE009'},{type:'keyDown',value:key},{type:'keyUp',value:key},{type:'keyUp',value:'\uE009'},
  ]}]});
  async function press(selector:string){
    await js("document.querySelector(arguments[0]).focus();return true;",[selector]);
    await wd('/actions',{actions:[{id:'keyboard',type:'key',actions:[
      {type:'keyDown',value:'\uE007'},{type:'keyUp',value:'\uE007'},
    ]}]});
  }
  const count=()=>js("return document.querySelectorAll('#objects > [data-id]').length");
  const shape=()=>js(`
    const object=document.querySelector('#objects > [data-id]');
    const rect=object.querySelector('rect');
    return {id:object.dataset.id,fill:rect.getAttribute('fill'),stroke:rect.getAttribute('stroke'),width:rect.getAttribute('width'),line:rect.getAttribute('stroke-width')};
  `);
  try{
    await until(()=>js("return document.querySelector('#connection')?.dataset.i18n==='files:desktopReady'"));
    const source=await js("return document.querySelector('.desk-tab.active').dataset.sessionId");
    await click('[data-add=rect]');await click(':popover-open [data-value=rect]');
    await js("const input=document.querySelector('#default-width');input.value=7;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
    const original=await shape();
    assert.equal(original.line,'7');
    await js("document.activeElement.blur();return true;");
    await keys('c');
    await click('#desk-tab-new');
    assert.equal(await count(),0);
    await keys('v');await until(async()=>await count()===1,3500);
    const pasted=await shape();
    assert.notEqual(pasted.id,original.id);
    assert.deepEqual({...pasted,id:original.id},original);
    await keys('z');await until(async()=>await count()===0);
    await press('#clipboard');await until(async()=>await count()===1,2500);
    assert.deepEqual({...await shape(),id:original.id},original);
    await click('#desk-tab-'+source);assert.deepEqual(await shape(),original);
    await click('#desk-tab-new');
    await js(`
      const b=document.createElement('button');b.id='sample-clipboard';
      b.onclick=()=>{
        const c=document.createElement('canvas');c.width=100;c.height=60;
        c.getContext('2d').fillRect(0,0,100,60);
        const written=window.__plain
          ? navigator.clipboard.writeText('机を切り替えて貼り付け')
          : navigator.clipboard.write([new ClipboardItem({'image/png':new Promise(r=>c.toBlob(r))})]);
        written.then(()=>window.__written=true,e=>window.__written=String(e));
      };
      document.body.appendChild(b);return true;
    `);
    for(const plain of [true,false]){
      await js("window.__plain=arguments[0];window.__written=false;return true;",[plain]);
      await press('#sample-clipboard');await until(()=>js("return window.__written"));
      assert.equal(await js("return window.__written"),true);
      await keys('v');
      await until(async()=>await count()===(plain?1:2),4000);
    }
    assert.match(await js("return document.querySelector('.markdown-text').textContent"),/机を切り替えて貼り付け/);
    assert.match(await js("return document.querySelector('#objects > [data-id]:last-child').dataset.id"),/^image-/);
  }catch(error){
    console.error(await js("return [document.querySelector('#message').textContent,document.activeElement.tagName,document.querySelectorAll('#objects > [data-id]').length]"));
    throw error;
  }finally{await stop();}
});
