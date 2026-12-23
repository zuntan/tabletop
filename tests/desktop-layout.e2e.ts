import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {desktopProfile,configId} from './desktop-profile';
import {launchDesktop,desktopBinary,until} from './desktop-webdriver';

// Use a nested X server without a WM. Desktop window managers (notably on
// Wayland) can override all requests to position an application window.
if(process.env.TABLETOP_TEST_WINDOW_PLACEMENT==='1')test('unavailable screen restores the complete window in the current work area',{skip:!desktopBinary,timeout:60000},async()=>{
  const profile=await desktopProfile(),path=join(profile.XDG_CONFIG_HOME,configId,'layout.toml');
  for(const [width,height] of [[700,610],[12000,11000]]){
    await writeFile(path,`[windows.main]\nx = 12650\ny = -4739\nwidth = ${width}\nheight = ${height}\n`);
    const app=await launchDesktop(profile);
    try{
      await until(()=>app.js("return document.querySelector('#connection')?.dataset.i18n==='files:desktopReady'"));
      const [w,h]=await app.js('return [screen.availWidth,screen.availHeight]');
      const rect=await app.wd('/window/rect');
      assert.equal(rect.width,Math.min(width,w));
      assert.equal(rect.height,Math.min(height,h));
      assert.ok(Math.abs(rect.x-(w-rect.width)/2)<=1,JSON.stringify(rect));
      assert.ok(Math.abs(rect.y-(h-rect.height)/2)<=1,JSON.stringify(rect));
    }finally{await app.stop();}
  }
});

test('normal exit restores dock edges, compact toolbar, detached search window and map corner',{skip:!desktopBinary,timeout:60000},async()=>{
  const profile=await desktopProfile(),path=join(profile.XDG_CONFIG_HOME,configId,'layout.toml');
  const first=await launchDesktop(profile);
  try{
    await first.click('#overview-placement');await first.click('#overview-placement-menu [data-tool-placement=bottom-right]');
    await first.click('[data-panel=tools] .desktop-dock-title');
    for(const [id,edge] of [['alignment','left'],['search','float']]){
      await first.js("const s=document.querySelector('[data-panel-placement='+arguments[0]+']');s.value=arguments[1];s.dispatchEvent(new Event('change'));return true;",[id,edge]);
    }
    await first.at('[data-panel-role=search][data-panel-ready=true]');
    await first.at('#desktop-ai');
    await first.js("return window.__TAURI__.event.emit('desktop-close-requested')").catch(()=>{});
    await until(async()=> (await readFile(path,'utf8')).includes('windows.main'));
    const layout=await readFile(path,'utf8');
    assert.match(layout,/windows.search/);
    assert.doesNotMatch(layout,/deskId|agent|sessionId|code|\.tabletop/);
  }finally{await first.stop();}
  const second=await launchDesktop(profile);
  try{
    assert.ok(await second.js("return !!document.querySelector('.desktop-dock-left [data-panel=alignment]')"));
    assert.ok(await second.js("return document.querySelector('[data-panel=tools]').classList.contains('desktop-dock-collapsed')"));
    assert.equal(await second.js("return document.querySelector('#desk-overview').dataset.corner"),'bottom-right');
    await second.at('[data-panel-role=search][data-panel-ready=true]');
    assert.equal((await second.wd('/window/handles')).length,2);
  }finally{await second.stop();}
});
