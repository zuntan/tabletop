import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openTestDesk} from './desk-browser';

test('a failed view refresh preserves the successful committed request result',{timeout:30_000},async()=>{
  const {page,call,close,errors}=await openTestDesk('request-view-failure');
  try{
    await page.evaluate(()=>{
      const layer=document.querySelector('#objects')!;
      const replace=layer.replaceChildren;
      layer.replaceChildren=function(...nodes){
        layer.replaceChildren=replace;
        throw Error('isolated view refresh failure');
      };
    });
    const result=await call('desk_execute',{operations:[{kind:'add',object:{id:'committed',type:'text',text:'Applied once'}}]});
    assert.equal(result.revision,1);
    assert.equal((await call('desk_summary')).revision,1);
    assert.equal((await call('desk_summary')).count,1);
    assert.equal((await call('desk_get',{id:'committed'})).text,'Applied once');
    assert.match(await page.locator('#message').innerText(),/isolated view refresh failure/);
    await call('desk_undo');
    assert.equal((await call('desk_summary')).count,0);
    assert.deepEqual(errors,[]);
  }finally{await close();}
});

test('a failed animation finish still acknowledges the committed move once',{timeout:30_000},async()=>{
 const {page,call,close,errors}=await openTestDesk('request-animation-failure');
 try{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await call('desk_execute',{snap:'exact',operations:[{kind:'add',object:{id:'moving',type:'rect',x:0,y:0,width:100,height:100}}]});
  await call('desk_point',{ids:['moving']});
  await page.evaluate(()=>{const layer=document.querySelector('#objects')!,replace=layer.replaceChildren;layer.replaceChildren=function(...nodes){layer.replaceChildren=replace;throw Error('isolated animation finish failure');};});
  const result=await call('desk_execute',{durationMs:60,snap:'exact',operations:[{kind:'update',id:'moving',patch:{x:100,y:120}}]});
  assert.equal(result.revision,2);assert.equal(result.animation.status,'interrupted');
  assert.equal((await call('desk_get',{id:'moving'})).x,100);
  await call('desk_undo');assert.equal((await call('desk_get',{id:'moving'})).x,0);assert.deepEqual(errors,[]);
 }finally{await close();}
});
