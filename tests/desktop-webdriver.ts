import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {testPort} from './desktop-profile';
export const desktopBinary=process.env.TABLETOP_DESKTOP_BINARY;
export async function until(check:()=>Promise<unknown>,limit=12000){
  const deadline=Date.now()+limit;
  let last:unknown;
  do{
    try{if(await check())return;}catch(e){last=e;}
    await delay(60);
  }while(Date.now()<deadline);
  throw Error('Timeout '+check+' '+String(last??''));
}
export async function launchDesktop(profile:NodeJS.ProcessEnv){
  const port=await testPort();
  const driver=spawn('WebKitWebDriver',['--host=127.0.0.1','--port='+port],{env:{...process.env,...profile},stdio:'ignore'});
  let session='',main='';
  async function wd(path:string,body?:unknown,method=body===undefined?'GET':'POST'):Promise<any>{
    const res=await fetch('http://127.0.0.1:'+port+session+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15_000)});
    const json=await res.json();if(json.value?.error)throw Error(JSON.stringify(json.value));return json.value;
  }
  const js=(script:string,args:unknown[]=[])=>wd('/execute/sync',{script,args});
  const click=(selector:string)=>js('document.querySelector(arguments[0]).click();return true;',[selector]);
  async function at(query:string){
    await until(async()=>{
      for(const handle of await wd('/window/handles')){
        await wd('/window',{handle});
        if(await js('return !!document.querySelector(arguments[0])',[query]))return true;
      }
      return false;
    });
  }
  async function stop(){
    if(session){
      await wd('/window',{handle:main}).catch(()=>{});
      await js("return window.__TAURI__.core.invoke('desktop_close')").catch(()=>{});
      await wd('',undefined,'DELETE').catch(()=>{});
    }
    driver.kill();
  }
  try{
    await until(()=>wd('/status'));
    session='/session/'+(await wd('/session',{capabilities:{alwaysMatch:{'webkitgtk:browserOptions':{binary:desktopBinary}}}})).sessionId;
    await at('#desktop-ai');
    main=await wd('/window');
    return {js,click,wd,at,stop,main};
  }catch(e){await stop();throw e;}
}
