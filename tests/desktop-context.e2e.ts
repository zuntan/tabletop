import {test} from 'node:test';
import assert from 'node:assert/strict';
import {desktopProfile} from './desktop-profile';
import {launchDesktop,desktopBinary,until} from './desktop-webdriver';

test('desktop context menus preserve input history and selection, and place copies at the cursor',{skip:!desktopBinary||process.env.TABLETOP_ISOLATED_CLIPBOARD!=='1',timeout:60000},async()=>{
  const app=await launchDesktop(await desktopProfile());
  const {js,click}=app;
  const menu=async(selector:string,x=280,y=260)=>js(`
    const target=document.querySelector(arguments[0]);
    target.dispatchEvent(new MouseEvent('contextmenu',{clientX:arguments[1],clientY:arguments[2],button:2,bubbles:true,cancelable:true}));
    return [...document.querySelectorAll('#desktop-context button')].map(b=>b.dataset.command);
  `,[selector,x,y]);
  async function choose(command:string){
    const id=await app.wd('/element',{using:'css selector',value:'#desktop-context [data-command='+command+']'});
    await app.wd('/element/'+Object.values(id)[0]+'/click',{});
  }
  async function rightClick(selector:string){
    const [x,y]=await js("const r=document.querySelector(arguments[0]).getBoundingClientRect();return [Math.round(r.left+10),Math.round(r.top+10)];",[selector]);
    await app.wd('/actions',{actions:[{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[
      {type:'pointerMove',origin:'viewport',x,y},{type:'pointerDown',button:2},{type:'pointerUp',button:2}
    ]}]});
    await until(()=>js("return !!document.querySelector('#desktop-context')"));
  }
  const field='[data-inline-text]';
  const value=()=>js("return document.querySelector('[data-inline-text]').value");
  const count=()=>js("return document.querySelectorAll('#objects > [data-id]').length");
  try{
    assert.deepEqual(await menu('#desk-menu'),[]);
    assert.deepEqual(await js("return ['#desk-menu','#desk-file-status'].map(s=>getComputedStyle(document.querySelector(s)).webkitUserSelect)"),['none','text']);
    assert.deepEqual(await menu('#canvas'),['paste']);
    await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return true");
    assert.equal(await js("return !document.querySelector('#desktop-context')"),true);
    await click('[data-add=text]');
    const content='Hello [example](https://example.org/)';
    await js("const t=document.querySelector('[data-inline-text]');t.focus();return document.execCommand('insertText',false,arguments[0]);",[content]);
    assert.deepEqual(await menu(field,5000,5000),['undo','redo','cut','copy','paste','selectAll']);
    assert.ok(await js("const r=document.querySelector('#desktop-context').getBoundingClientRect();return r.right<=innerWidth+1&&r.bottom<=innerHeight+1"));
    await choose('undo');assert.equal(await value(),'');
    await menu(field);await choose('redo');assert.equal(await value(),content);
    await menu(field);await choose('selectAll');
    assert.equal(await js("return document.activeElement.selectionEnd"),content.length);
    await rightClick(field);await choose('cut');assert.equal(await value(),'');
    await menu(field);await choose('paste');await until(async()=>await value()===content);
    await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Enter',ctrlKey:true}));return true");
    await until(async()=>await count()===1);
    const card='#objects > [data-id]';
    assert.deepEqual(await menu(card),['copy','paste']);
    await choose('copy');
    const position=await js("const r=document.querySelector('#canvas').getBoundingClientRect();return [r.x+120,r.y+144]");
    assert.deepEqual(await menu('#canvas',position[0],position[1]),['paste']);
    await choose('paste');
    await until(async()=>await count()===2);
    const rect=await js("const r=document.querySelectorAll('#objects > [data-id]')[1].getBoundingClientRect();return [r.left,r.top]");
    assert.ok(rect.every((n:number,i:number)=>Math.abs(n-position[i])<=16),JSON.stringify({position,rect}));
    const selectedCount=()=>js("return document.querySelectorAll('[data-human-selection]').length");
    await js("document.querySelector('#canvas').dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'a',ctrlKey:true}));return true");
    assert.equal(await selectedCount(),2);
    await menu('#canvas');assert.equal(await selectedCount(),2);
    await menu(card);assert.equal(await selectedCount(),2);
    await choose('copy');await menu('#canvas');await choose('paste');
    await until(async()=>await count()===4);
    await menu(card);assert.equal(await selectedCount(),1);
    await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return true");
    await js("document.querySelector('#tab-search').click();document.querySelector('#text-list-query').value='Hello';document.querySelector('#text-list-search').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true;");
    await until(()=>js("return !!document.querySelector('.text-list-row')"));
    await click('.text-list-row');
    await until(()=>js("return getSelection()?.toString()==='Hello'"));
    const selected='.markdown-text[data-text-selection]';
    assert.deepEqual(await menu(selected),['copy','selectAll']);
    await choose('selectAll');
    assert.match(await js("return getSelection().toString()"),/Hello example/);
    await rightClick(selected);await choose('copy');
    assert.ok(await js("return !!document.querySelector('.markdown-text[data-text-selection]')"));
    await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Escape'}));return true");
    await click('[data-add=text]');await menu(field);await choose('paste');
    await until(async()=>String(await value()).includes('[example](https://example.org/)'));
  }finally{await app.stop();}
});
