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
