import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openTestDesk} from './desk-browser';
import {decodeDeskFile} from '../src/desk-file';

test('normal SAVE/LOAD, overwrite, links, history and offline download remain distinct',{timeout:60000},async()=>{
 const root=await mkdtemp(join(tmpdir(),'tabletop-file-ui-'));const old=process.env.TABLETOP_SAVE_ROOT;process.env.TABLETOP_SAVE_ROOT=root;
 const fixture=await openTestDesk('file-history');if(old===undefined)delete process.env.TABLETOP_SAVE_ROOT;else process.env.TABLETOP_SAVE_ROOT=old;
 const {page,call,close,errors}=fixture;const path=join(root,'first.tabletop');
 const choose=async(id:string)=>{await page.locator('#file-menu').click();await page.locator(id).click();};
 const enterPath=async(path:string)=>{await page.getByRole('textbox',{name:'机ファイルのパス',exact:true}).fill(path);await page.locator('[data-dialog-choice="accept"]').click();};
 const saved=()=>page.waitForFunction(()=>document.querySelector('#message')?.textContent?.startsWith('保存完了'));
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'first',type:'text',text:'first note'}}]});
  await choose('#save-desk');await enterPath(path);await saved();assert.equal((await decodeDeskFile(await readFile(path))).objects[0].text,'first note');
  await call('desk_execute',{operations:[{kind:'update',id:'first',patch:{text:'changed'}}]});
  await choose('#save-desk');await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.startsWith('保存完了'));
  await page.waitForTimeout(100);assert.equal((await decodeDeskFile(await readFile(path))).objects[0].text,'changed');
  await page.locator('#desk-link-options').click();await page.locator('[data-link-choice="desk"]').click();await page.locator('#add-desk-link').click();await enterPath(path);await page.locator('.inline-editor').waitFor();await page.keyboard.press('Enter');
  const state=await call('desk_state');const link=state.objects.find((o:any)=>o.deskPath===path);assert.ok(link);assert.equal(link.type,'link');
  await page.locator(`[data-open-desk="${link.id}"]`).click();await page.locator('[data-dialog-choice="cancel"]').click();assert.equal((await call('desk_summary')).count,2);
  await page.locator(`[data-open-desk="${link.id}"]`).click();await page.locator('[data-dialog-choice="discard"]').click();await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.startsWith('読込完了：'));assert.equal((await call('desk_summary')).count,1);
  await choose('#load-desk');await enterPath(join(root,'missing.tabletop'));await page.locator('[data-dialog-choice="confirm"]').click();await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.includes('読込失敗'));assert.equal((await call('desk_summary')).count,1);
  await choose('#recent-desks');await page.locator('#recent-desks-all').click();assert.equal(await page.locator('#confirm-dialog [data-dialog-choice="0"]').count(),1);await page.locator('[data-dialog-choice="0"]').click();await page.locator('[data-dialog-choice="cancel"]').click();
  const download=page.waitForEvent('download');await choose('#download-desk');await download;
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tabletop.files.recent.v1')??'[]').length),1);
  await choose('#recent-desks');await page.locator('#recent-desks-all').click();await page.locator('[data-dialog-choice="0"]').click();await page.locator('[data-dialog-choice="remove"]').click();assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tabletop.files.recent.v1')??'[]').length),0);
  await mkdir('tmp/file-history',{recursive:true});await page.locator('#file-menu').click();await page.screenshot({path:'tmp/file-history/menu.png'});
  assert.deepEqual(errors,[]);
 }finally{await close();await rm(root,{recursive:true,force:true});}
});

test('server save and load work without secure-context randomUUID',{timeout:30_000},async()=>{
 const root=await mkdtemp(join(tmpdir(),'tabletop-http-lan-')),path=join(root,'lan.tabletop');
 const {page,call,close,errors}=await openTestDesk('file-lan-uuid',`Object.defineProperty(crypto,'randomUUID',{configurable:true,value:undefined});`);
 const choose=async(id:string)=>{await page.locator('#file-menu').click();await page.locator(id).click();};
 const enter=async()=>{await page.getByRole('textbox',{name:'机ファイルのパス',exact:true}).fill(path);await page.locator('[data-dialog-choice="accept"]').click();};
 try{
  await call('desk_execute',{operations:[{kind:'add',object:{id:'note',type:'text',text:'LAN safe save'}}]});
  await choose('#save-desk');await enter();await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.startsWith('保存完了：'));
  assert.equal((await decodeDeskFile(await readFile(path))).objects[0].text,'LAN safe save');
  await call('desk_execute',{operations:[{kind:'update',id:'note',patch:{text:'changed'}}]});
  await choose('#load-desk');await enter();await page.locator('[data-dialog-choice="discard"]').click();
  await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.startsWith('読込完了：'));
  assert.equal((await call('desk_get',{id:'note'})).text,'LAN safe save');assert.deepEqual(errors,[]);
 }finally{await close();await rm(root,{recursive:true,force:true});}
});

test('only a local overwrite destination is shown, including MCP writes, recent files and upload', {timeout:35_000},async()=>{
  const root=await mkdtemp(join(tmpdir(),'tabletop-history-destination-'));
  const {page,call,close,errors}=await openTestDesk('browser-quick-history');
  const path=join(root,'保存テスト.tabletop');
  const status=page.locator('#desk-file-status');
  const recent=page.locator('#recent-desk-menu');
  const openRecent=async()=>{
    await page.locator('#file-menu').click();
    await page.locator('#recent-desks').click();
    await recent.waitFor();
  };
  try{
    assert.ok(await status.isHidden());
    await call('desk_execute',{operations:[{kind:'add',object:{type:'text',id:'original',text:'Saved'}}]});
    await call('desk_save',{path});
    assert.ok(await status.isVisible());
    assert.equal(await status.textContent(),path);
    assert.equal(await status.getAttribute('title'),path);
    await page.evaluate(p=>{
      const rows=[p,...Array.from({length:33},(_,i)=>'/project/'+i+'/same.tabletop')].map(path=>({name:'机',path,usedAt:'now'}));
      localStorage.setItem('tabletop.files.recent.v1',JSON.stringify(rows));
    },path);
    await call('desk_execute',{operations:[{kind:'update',id:'original',patch:{text:'Working'}}]});
    await openRecent();
    const entries=recent.locator('[role=menuitem][title]');
    assert.equal(await entries.count(),10);
    assert.equal(await entries.nth(1).textContent(),'0/same.tabletop');
    await entries.first().click();
    await page.locator('[data-dialog-choice=cancel]').click();
    assert.equal((await call('desk_get',{id:'original'})).text,'Working');
    await openRecent();
    await entries.first().click();
    await page.locator('[data-dialog-choice=discard]').click();
    await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.startsWith('読込完了'));
    assert.equal((await call('desk_get',{id:'original'})).text,'Saved');
    assert.equal(await status.textContent(),path);
    await openRecent();
    await page.locator('#recent-desks-all').click();
    assert.equal(await page.locator('#confirm-dialog [data-dialog-choice]').count(),31);
    assert.equal(await page.locator('.confirm-dialog-list').evaluate(el=>el.scrollTop===0&&el.scrollHeight>el.clientHeight),true);
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-dialog-choice')),'cancel');
    await page.keyboard.press('Escape');
    await page.locator('#desk-link-options').click();
    await page.locator('[data-link-choice=desk]').click();
    assert.equal(await page.locator('#desk-link-history button').count(),10);
    await page.locator('#desk-link-history button').first().click();
    await page.locator('.inline-editor').waitFor();await page.keyboard.press('Enter');
    assert.ok((await call('desk_state')).objects.some((o:{deskPath?:string})=>o.deskPath===path));
    await page.locator('#file-menu').click();
    await Promise.all([page.waitForEvent('download'),page.locator('#download-desk').click()]);
    assert.equal(await status.textContent(),path);
    await page.locator('#desk-file').setInputFiles(path);
    await page.locator('[data-dialog-choice=confirm]').click();
    await status.waitFor({state:'hidden'});
    assert.equal(await status.textContent(),'');
    assert.equal(await status.getAttribute('title'),'');
    assert.equal((await call('desk_summary')).count,1);
    assert.deepEqual(errors,[]);
  }finally{await close();await rm(root,{recursive:true,force:true});}
});

test('recent submenu fits narrow screens and can be navigated and dismissed with the keyboard', {timeout:25_000},async()=>{
  const {page,errors,close}=await openTestDesk('browser-recent-small');
  try{
    await page.evaluate(()=>localStorage.setItem('tabletop.files.recent.v1',JSON.stringify(
      Array.from({length:12},(_,i)=>({name:'Desk',path:'/'+('very long title '.repeat(25))+i+'.tabletop',usedAt:'now'})))));
    await page.setViewportSize({width:350,height:480});
    const menu=page.locator('#file-menu'),recent=page.locator('#recent-desk-menu');
    await menu.focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'recent-desks');
    await page.keyboard.press('ArrowRight');
    assert.ok(await recent.isVisible());
    const bounds=(await recent.boundingBox())!;
    assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=350&&bounds.y+bounds.height<=480);
    assert.ok(await recent.getByText('戻る',{exact:true}).isVisible());
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'recent-desks-all');
    await page.keyboard.press('Escape');
    assert.ok(await recent.isHidden());
    assert.ok(await page.locator('#file-menu-panel').isVisible());
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#file-menu-panel').isHidden());
    assert.deepEqual(errors,[]);
  }finally{await close();}
});
