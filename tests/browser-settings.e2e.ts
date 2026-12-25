import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Page} from 'playwright';
import {decodeDeskFile} from '../src/desk-file';
import {browserPreferencesKey} from '../src/browser-preferences';
import {openTestDesk} from './desk-browser';

async function settings(page:Page,scope:'desk'|'preferences'){
  await page.locator('#desk-menu').click();
  await page.locator(scope==='desk'?'#open-desk-settings':'#open-browser-preferences').click();
  const dialog=page.locator('#browser-settings:modal');
  await dialog.waitFor();
  assert.equal(await dialog.getAttribute('data-scope'),scope);
  return dialog;
}

test('browser preferences are local, inherit previous fonts and are copied only to new desks', {timeout:35_000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'tabletop-settings-'));
  const {page,call,port,close,errors}=await openTestDesk('browser-prefs',
    `if(!localStorage.getItem('tabletop.font-defaults'))localStorage.setItem('tabletop.font-defaults',JSON.stringify({sans:'Legacy Sans'}));`);
  try{
    const before=await call('desk_settings');
    assert.equal(before.fonts.sans,'Legacy Sans');
    const readPrefs=()=>page.evaluate(key=>localStorage.getItem(key),browserPreferencesKey);
    const dialog=await settings(page,'preferences');
    await dialog.locator('#ui-font').fill('Test UI; color: red');
    await dialog.locator('.settings-primary').click();
    assert.equal(await readPrefs(),null);
    await dialog.locator('#ui-font').fill('Cancelled Font');
    await page.keyboard.press('Escape');
    assert.equal(await readPrefs(),null);
    await settings(page,'preferences');
    await dialog.locator('#ui-font').fill('Test UI');
    await dialog.locator('#settings-tab-look').click();
    await dialog.getByLabel('壁紙',{exact:true}).selectOption('plain-pink');
    await dialog.locator('#settings-tab-grid').click();
    await dialog.locator('#grid-interval').fill('72');
    await dialog.locator('#settings-tab-fonts').click();
    assert.equal(await dialog.locator('#card-font-sans').inputValue(),'Legacy Sans');
    await dialog.locator('#card-font-sans').fill('My Card Font');
    await dialog.locator('.settings-primary').click();
    const stored=await readPrefs();
    assert.equal(JSON.parse(stored!).uiFont,'Test UI');
    assert.match(await page.locator('header').evaluate(el=>getComputedStyle(el).fontFamily),/Test UI/);
    assert.deepEqual(await call('desk_settings'),before);
    const path=join(dir,'existing.tabletop');
    await call('desk_save',{path});
    const file=await decodeDeskFile(await readFile(path));
    assert.equal(file.settings.fonts?.sans,'Legacy Sans');
    assert.equal(JSON.stringify(file.settings).includes('Test UI'),false);
    await call('desk_execute',{operations:[{kind:'fonts_update',patch:{sans:'Override'}}]});
    const current=await call('desk_summary');
    await call('desk_load',{path,confirm:true,expectedRevision:current.revision,expectedSessionId:current.sessionId});
    assert.equal((await call('desk_settings')).fonts.sans,'Legacy Sans');
    assert.equal(await readPrefs(),stored);
    await page.goto('http://127.0.0.1:'+port+'/?connect=off');
    await page.locator('#desk-menu').waitFor();
    assert.match(await page.locator('header').evaluate(el=>getComputedStyle(el).fontFamily),/Test UI/);
    assert.equal(await page.locator('#desk-background').getAttribute('fill'),'#fff2f5');
    assert.equal(await page.locator('#dots').getAttribute('width'),'72');
    assert.equal(await page.locator('#app').evaluate(el=>el.style.getPropertyValue('--card-font-family')),'My Card Font, sans-serif');
    assert.deepEqual(errors,[]);
  }finally{await close();await rm(dir,{recursive:true,force:true});}
});

test('reset confirms one tab, combines grid changes into one Undo and keeps other settings intact',{timeout:30_000},async()=>{
  const {page,call,close,errors}=await openTestDesk('browser-reset');
  try{
    const original=await call('desk_settings');
    await call('desk_execute',{operations:[
      {kind:'background_update',patch:{wallpaper:'wood',titleBackground:'#abc123',gridStyle:'lines',originAxes:true,showGrid:true}},
      {kind:'grid_update',patch:{interval:120,snapDivisions:3,enabled:false}},
    ]});
    const before=await call('desk_settings');
    const dialog=await settings(page,'desk');
    await dialog.locator('#settings-tab-grid').click();
    const reset=dialog.locator('#settings-reset');
    await reset.click();
    assert.equal(await page.locator('#confirm-dialog button:focus').getAttribute('data-dialog-choice'),'no');
    await page.keyboard.press('Escape');
    assert.ok(await dialog.isVisible());
    assert.deepEqual(await call('desk_settings'),before);
    const revision=(await call('desk_summary')).revision;
    await reset.click();await page.locator('[data-dialog-choice="yes"]').click();
    const after=await call('desk_settings');
    assert.equal(after.grid.interval,original.grid.interval);
    assert.equal(after.grid.enabled,false);
    assert.equal(after.background.originAxes??false,false);
    assert.equal(after.background.gridStyle??'dots','dots');
    assert.equal(after.background.wallpaper,'wood');
    assert.equal(after.background.titleBackground,'#abc123');
    assert.equal((await call('desk_summary')).revision,revision+1);
    await call('desk_undo');
    assert.deepEqual(await call('desk_settings'),before);
    await page.keyboard.press('Escape');
    assert.deepEqual(errors,[]);
  }finally{await close();}
});

test('storage denial preserves the current desk and the unsaved preference draft', {timeout:20_000},async()=>{
  const {page,call,close,errors}=await openTestDesk('browser-no-storage',
    `Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}});`);
  try{
    const before=await call('desk_settings');
    const dialog=await settings(page,'preferences');
    await dialog.locator('#ui-font').fill('Draft Font');
    await dialog.locator('.settings-primary').click();
    assert.match(await dialog.locator('.settings-note').innerText(),/保存できません/);
    assert.equal(await dialog.locator('#ui-font').inputValue(),'Draft Font');
    assert.equal(await page.locator('html[data-ui-font]').count(),0);
    await page.keyboard.press('Escape');
    assert.deepEqual(await call('desk_settings'),before);
    assert.deepEqual(errors,[]);
  }finally{await close();}
});

test('closing settings releases both numeric preset palettes and their global listeners',{timeout:25_000},async()=>{
  const {page,close,errors}=await openTestDesk('browser-settings-dispose');
  const session=await page.context().newCDPSession(page);
  async function listeners(target:'document'|'window',type:string){
    const {result}=await session.send('Runtime.evaluate',{expression:target});
    const {listeners}=await session.send('DOMDebugger.getEventListeners',{objectId:result.objectId!});
    return listeners.filter(l=>l.type===type).length;
  }
  const counts=()=>Promise.all([listeners('document','scroll'),listeners('window','resize')]);
  try{
    const before=await counts();
    for(const scope of ['desk','preferences','desk'] as const){
      const dialog=await settings(page,scope);
      await dialog.locator('#settings-tab-grid').click();
      await dialog.getByRole('button',{name:'グリッド間隔の候補',exact:true}).click();
      await page.keyboard.press('Escape');
      assert.ok(await dialog.isVisible());
      await page.keyboard.press('Escape');
      await page.locator('#browser-settings').waitFor({state:'detached'});
      assert.deepEqual(await counts(),before);
    }
    assert.deepEqual(errors,[]);
  }finally{await session.detach();await close();}
});

test('desk shortcuts resume as soon as the header menus and settings are closed', {timeout:25_000},async()=>{
  const {page,call,close,errors}=await openTestDesk('browser-header-shortcuts');
  try{
    await call('desk_execute',{operations:[{kind:'add',object:{id:'note',type:'text',text:'History'}}]});
    const dialog=await settings(page,'desk');
    await dialog.locator('.settings-primary').click();
    await dialog.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'desk-menu');
    await page.keyboard.press('Control+z');
    assert.equal((await call('desk_summary')).count,0);
    const file=page.locator('#file-menu');
    await file.click();
    await page.keyboard.press('Control+y');
    assert.equal((await call('desk_summary')).count,0,'open menu holds the shortcuts');
    await file.click();
    await page.keyboard.press('Control+y');
    assert.equal((await call('desk_summary')).count,1);
    await page.keyboard.press('Space');
    assert.equal(await file.evaluate(el=>(el as HTMLButtonElement).popoverTargetElement?.matches(':popover-open')),true);
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowDown');
    assert.equal(await file.evaluate(el=>(el as HTMLButtonElement).popoverTargetElement?.contains(document.activeElement)),true);
    assert.deepEqual(errors,[]);
  }finally{await close();}
});
