import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {desktopConnections,desktopRequestFactory} from '../src/desktop-connection';

test('native Markdown checkbox ink survives zoom, toggle, PNG and PDF export',{
  timeout:90_000,skip:!process.env.TABLETOP_CHECKBOX_STATE,
},async()=>{
  const state=JSON.parse(await readFile(process.env.TABLETOP_CHECKBOX_STATE!,'utf8'));
  async function wd(path:string,body:unknown):Promise<any>{
    const r=await fetch(state.url+`/session/${state.session}`+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20_000)});
    const v=(await r.json()).value;if(!r.ok||v?.error)throw Error(JSON.stringify(v));return v;
  }
  const js=(script:string,args:unknown[]=[])=>wd('/execute/sync',{script,args});
  const connection=(await desktopConnections(state.connection)).desks[0];assert.ok(connection);
  const request=desktopRequestFactory(state.connection)(connection.deskId);
  const before=await request({method:'summary'}) as any;
  assert.equal(before.count,0,'Use a disposable empty app; never replace a human desk');
  const source='- [ ] 未完了\n- [x] 完了';
  const ids=['checkbox-test','checkbox-test-small'];
  await request({method:'execute',expectedRevision:before.revision,snap:'exact',operations:ids.map((id,i)=>({kind:'add',object:{id,type:'text',x:100+i*540,y:100,width:480,height:300,fontSize:i?18:28,padding:24,text:source,fill:i?'#effcf4':'#eff6ff',fillOpacity:1,textColor:i?'#243247':'#7f1d1d'}}))});
  // Sample actual pixels, not just computed CSS: a checked box must have ink in
  // its center and an unchecked box must not. Borders are outside the sample.
  const pixelScript=`
    const done=arguments[arguments.length-1],data=arguments[0],rects=arguments[1];
    const image=new Image();image.onload=()=>{try{
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
      done(rects.map(r=>{let ink=0;const x=Math.ceil(r.x+r.width*.24),y=Math.ceil(r.y+r.height*.24),right=Math.floor(r.x+r.width*.76),bottom=Math.floor(r.y+r.height*.76);
        for(let yy=y;yy<=bottom;yy++)for(let xx=x;xx<=right;xx++){const p=ctx.getImageData(xx,yy,1,1).data;if(p[3]>200&&(p[0]+p[1]+p[2])/3<150)ink++;}
        return{checked:r.checked,ink};}));
    }catch(e){done({error:String(e)})}};image.onerror=()=>done({error:'Image decode failed'});image.src=data;
  `;
  const assertInk=(samples:any[])=>{assert.ok(Array.isArray(samples),JSON.stringify(samples));for(const sample of samples)assert.ok(sample.checked?sample.ink>=2:sample.ink===0,JSON.stringify(sample));};
  const report:any[]=[];
  for(const [i,id] of ids.entries())for(const zoom of [.4,.7,1,1.4]){
    await request({method:'camera_move',center:{x:340+i*540,y:250},zoom,durationMs:0});
    await wd('/execute/async',{script:'const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));',args:[]});
    const rects=await js(`return [...document.querySelectorAll('[data-id="'+arguments[0]+'"] .task-list-checkbox')].map(e=>{const r=e.getBoundingClientRect();return {checked:e.checked,x:r.x*devicePixelRatio,y:r.y*devicePixelRatio,width:r.width*devicePixelRatio,height:r.height*devicePixelRatio};});`,[id]);
    const r=await fetch(state.url+`/session/${state.session}/screenshot`);const png=(await r.json()).value;
    const samples=await wd('/execute/async',{script:pixelScript,args:['data:image/png;base64,'+png,rects]});
    await writeFile('/tmp/tabletop-checkbox-pixel-diagnostic.png',Buffer.from(png,'base64'));
    await writeFile('/tmp/tabletop-checkbox-pixel-diagnostic.json',JSON.stringify({id,zoom,rects,samples}));
    assertInk(samples);report.push({id,zoom,samples});
    if(i===0&&zoom===.7)await writeFile('/tmp/tabletop-checkbox-fixed-screen.png',Buffer.from(png,'base64'));
  }
  const raster=await request({method:'raster',ids,scale:1}) as any;
  const rects=await js(`return [...document.querySelectorAll('.task-list-checkbox')].map(e=>{const r=e.getBoundingClientRect(),g=e.closest('[data-id]'),p=new DOMPoint(r.x,r.y).matrixTransform(g.getScreenCTM().inverse());return {checked:e.checked,x:Number(g.getAttribute('transform').match(/translate\\(([^ ]+)/)[1])+p.x-100,y:100+p.y-100,width:r.width/g.getScreenCTM().a,height:r.height/g.getScreenCTM().d};});`);
  assertInk(await wd('/execute/async',{script:pixelScript,args:[raster.dataUrl,rects]}));
  await writeFile('/tmp/tabletop-checkbox-fixed-export.png',Buffer.from(raster.dataUrl.split(',')[1],'base64'));
  // Real pointer click, using the measured fractional-scale workaround.
  await request({method:'camera_move',center:{x:340,y:250},zoom:.7,durationMs:0});
  const point=await js(`const r=document.querySelector('[data-id="checkbox-test"] input').getBoundingClientRect();return {x:Math.round((r.x+r.width/2)*devicePixelRatio),y:Math.round((r.y+r.height/2)*devicePixelRatio)};`);
  try{await wd('/actions',{actions:[{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,...point},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});}
  finally{await fetch(state.url+`/session/${state.session}/actions`,{method:'DELETE'});}
  assert.equal((await request({method:'get',id:ids[0]}) as any).text,source.replace('[ ]','[x]'));
  await request({method:'undo'});assert.equal((await request({method:'get',id:ids[0]}) as any).text,source);
  const pdf=await request({method:'pdf_export'}) as any;
  const bytes=Buffer.from(pdf.base64,'base64');assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  await writeFile('/tmp/tabletop-checkbox-fixed.pdf',bytes);
  console.log(JSON.stringify({screens:report,clickAndUndo:'passed',png:'passed',pdf:'written; visual inspection required'}));
});
