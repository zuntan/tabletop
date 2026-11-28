import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {desktopConnections,desktopRequestFactory} from '../src/desktop-connection';

// Explicitly targets a persistent development window; does not close it or replace its desk.
test('native persistent window accepts trusted pointer, keyboard, wheel and clipboard input',{
  timeout:90_000,skip:!process.env.TABLETOP_DEBUG_STATE,
},async()=>{
  const state=JSON.parse(await readFile(process.env.TABLETOP_DEBUG_STATE!,'utf8'));
  async function wd(path:string,body?:unknown,method=body===undefined?'GET':'POST'):Promise<any>{
    const response=await fetch(state.url+`/session/${state.session}`+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20_000)});
    const result=(await response.json()).value;
    if(!response.ok||result?.error)throw Error(JSON.stringify(result));return result;
  }
  const script=(code:string,args:unknown[]=[])=>wd('/execute/sync',{script:code,args});
  // This WebKitGTK/Wry fractional-scale combination dispatches driver coordinates
  // in physical pixels, although DOM rectangles are CSS pixels. Record the bridge.
  const coordinateScale=await script('return devicePixelRatio');
  const pointerPoint=(p:{x:number;y:number})=>({x:Math.round(p.x*coordinateScale),y:Math.round(p.y*coordinateScale)});
  async function actions(value:any[]){try{await wd('/actions',{actions:value});}finally{await wd('/actions',undefined,'DELETE');}}
  const key=(type:string,value:string)=>({type,value});
  const ctrl=(letter:string)=>[key('keyDown','\uE009'),key('keyDown',letter),key('keyUp',letter),key('keyUp','\uE009')];
  const keys=(sequence:any[])=>actions([{type:'key',id:'keyboard',actions:sequence}]);
  async function click(selector:string){
    const p=await script('const r=document.querySelector(arguments[0]).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}',[selector]);
    await actions([{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,...pointerPoint(p)},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]);
  }
  const connection=(await desktopConnections(state.connection)).desks[0];assert.ok(connection);
  const request=desktopRequestFactory(state.connection)(connection.deskId);
  const probe='desktop-input-probe-'+Date.now();let added=false;
  const report:Record<string,unknown>={backend:'WebKitGTK',deskId:connection.deskId,coordinateScale};
  assert.equal(await script(`return !!document.activeElement?.closest('input,textarea,[contenteditable="true"]') || !!document.querySelector('#confirm-dialog');`),false,'Human editing is active; defer automation without sending input');
  try{
    await script(`
      if(document.querySelector('#desktop-input-probe'))throw Error('A probe is already present');
      const box=document.createElement('div');box.id='desktop-input-probe';
      box.style.cssText='position:fixed;left:12px;top:200px;z-index:100000;background:white;border:2px solid blue;padding:12px;width:310px;color:black';
      box.innerHTML='<div>自動入力の一時テスト（終了後に消去）</div><input id="probe-source" value="native clipboard sample"><input id="probe-target"><button id="probe-button">Click</button><div id="probe-scroll" style="height:70px;overflow:auto"><div style="height:500px">Scroll</div></div>';
      document.body.append(box);window.__inputProbeEvents=[];window.__inputProbeClicks=0;
      for(const type of ['pointerdown','keydown','keyup','wheel','copy','paste'])box.addEventListener(type,e=>window.__inputProbeEvents.push({type,target:e.target.id,trusted:e.isTrusted,key:e.key,types:e.clipboardData?[...e.clipboardData.types]:undefined}),true);
      document.querySelector('#probe-button').onclick=()=>window.__inputProbeClicks++;
      return true;
    `);
    await click('#probe-button');assert.equal(await script('return window.__inputProbeClicks'),1);report.click='passed';
    await click('#probe-target');
    await keys([...`input-test`].flatMap(char=>[key('keyDown',char),key('keyUp',char)]));
    assert.equal(await script('return document.querySelector("#probe-target").value'),'input-test');report.keyboard='passed';
    await click('#probe-source');await keys([...ctrl('a'),{type:'pause',duration:100},...ctrl('c'),{type:'pause',duration:300}]);
    report.sourceSelection=await script('const e=document.querySelector("#probe-source");return {value:e.value,start:e.selectionStart,end:e.selectionEnd}');
    await click('#probe-target');await keys([...ctrl('a'),{type:'pause',duration:150}]);
    report.targetSelection=await script('const e=document.querySelector("#probe-target");return {start:e.selectionStart,end:e.selectionEnd}');
    await keys([...ctrl('v'),{type:'pause',duration:150}]);
    const pasted=await script('return document.querySelector("#probe-target").value');
    report.clipboardText=pasted==='native clipboard sample'?'passed':'failed';
    report.pasted=pasted;
    const scroll=await script('const r=document.querySelector("#probe-scroll").getBoundingClientRect();return {x:Math.round(r.x+20),y:Math.round(r.y+20)}');
    await actions([{type:'wheel',id:'wheel',actions:[{type:'scroll',duration:200,...pointerPoint(scroll),deltaX:0,deltaY:100,origin:'viewport'}]}]);
    assert.ok(await script('return document.querySelector("#probe-scroll").scrollTop>0'));report.wheel='passed';
    const events=await script('return window.__inputProbeEvents');
    for(const type of ['pointerdown','keydown','keyup','wheel','paste'])assert.ok(events.some((e:any)=>e.type===type&&e.trusted),type+' must be a trusted WebView event');
    report.trustedEvents=[...new Set(events.map((e:any)=>e.type))];
    await script('document.querySelector("#desktop-input-probe").remove();document.activeElement?.blur();return true');
    // Add a throwaway shape in the visible viewport. Never move a human object.
    const camera=await request({method:'camera_get'}) as any;
    const {center:worldCenter,zoom}=camera;
    const before=await request({method:'summary'}) as any;
    await request({method:'execute',expectedRevision:before.revision,snap:'exact',operations:[{kind:'add',object:{id:probe,type:'rect',x:worldCenter.x-70/zoom,y:worldCenter.y-50/zoom,width:140/zoom,height:100/zoom,text:'入力テスト',fill:'#fecaca',fillOpacity:1}}]});added=true;
    const original=await request({method:'get',id:probe}) as any;
    const center=await script('const r=document.querySelector(`#objects > [data-id="${arguments[0]}"]`).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}',[probe]);
    await actions([
      {type:'key',id:'keyboard',actions:[key('keyDown','\uE00A'),{type:'pause',duration:300},{type:'pause',duration:100},key('keyUp','\uE00A')]},
      {type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,...pointerPoint(center)},{type:'pointerDown',button:0},{type:'pointerMove',duration:300,...pointerPoint({x:center.x+60,y:center.y+35})},{type:'pointerUp',button:0}]},
    ]);
    const moved=await request({method:'get',id:probe}) as any;
    assert.ok(Math.abs(moved.x-original.x)>10,'real drag must move the shape');report.drag='passed';
    const revision=(await request({method:'summary'}) as any).revision;
    await keys(ctrl('z'));
    const undone=await request({method:'get',id:probe}) as any;
    assert.equal(undone.x,original.x);assert.equal(undone.y,original.y);report.shortcutUndo='passed';
    assert.ok((await request({method:'summary'}) as any).revision>revision);
    report.api=await script('return {clipboardRead:typeof navigator.clipboard?.read,clipboardWrite:typeof navigator.clipboard?.write,ClipboardItem:typeof ClipboardItem}');
    const png=await wd('/screenshot');await writeFile('/tmp/tabletop-desktop-input-tested.png',Buffer.from(png,'base64'));
    console.log(JSON.stringify(report));
  }finally{
    report.events=await script('return {probe:window.__inputProbeEvents,global:window.__tabletopDebug?.events.slice(-12)}');
    await writeFile('/tmp/tabletop-desktop-input-last.png',Buffer.from(await wd('/screenshot'),'base64'));
    await script('document.querySelector("#desktop-input-probe")?.remove();delete window.__inputProbeEvents;delete window.__inputProbeClicks;return true');
    if(added)await request({method:'execute',operations:[{kind:'delete',id:probe}]});
    await request({method:'point',ids:[]});
    await writeFile('/tmp/tabletop-desktop-input-report.json',JSON.stringify(report,null,2));
  }
  assert.equal(report.clipboardText,'passed','Trusted copy/paste events arrived, but clipboard contents did not round-trip; inspect the diagnostic report');
});
