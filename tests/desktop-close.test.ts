import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {startDesktopHost} from '../src/desktop-host';

test('close prevents changes while flushing, rejects duplicate requests, and unblocks if native close fails',async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  let close!:()=>void,release!:()=>void;
  let allow=false,fail=true,locked=false,asked=0;
  const errors:unknown[]=[],calls:unknown[]=[];
  const api={
    event:{listen:async(name:string,fn:()=>void)=>{assert.equal(name,'desktop-close-requested');close=fn;}},
    core:{invoke:async(name:string,args:unknown)=>{
      if(name==='desktop_ready')return {platform:'test'};
      assert.equal(name,'desktop_close');
      assert.ok(locked);
      calls.push(args);
      if(fail)throw Error('native close failed');
    }},
  };
  try{
    Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI__:api}});
    await startDesktopHost({
      ready(){},canClose:async()=>{asked++;return allow;},
      setClosing:state=>{locked=state;},
      beforeClose:async()=>{
        assert.ok(locked);
        await new Promise<void>(resolve=>{release=resolve;});
        return {groups:[]};
      },
      report:e=>errors.push(e),
    });
    close();await setImmediate();
    assert.equal(locked,false);assert.deepEqual(calls,[]);
    allow=true;close();await setImmediate();assert.ok(locked);
    close();await setImmediate();assert.equal(asked,2);
    release();await setImmediate();
    assert.equal(locked,false);assert.match(String(errors[0]),/native close failed/);
    assert.deepEqual(calls,[{layout:{groups:[]}}]);
    fail=false;close();await setImmediate();release();await setImmediate();
    assert.equal(calls.length,2);assert.equal(errors.length,1);assert.ok(locked);
  }finally{
    if(original)Object.defineProperty(globalThis,'window',original);
    else Reflect.deleteProperty(globalThis,'window');
  }
});
