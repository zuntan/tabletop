// Development-only WebKit driver client. Operates the persistent app window,
// not a Chromium copy. Start WebKitWebDriver with TAURI_WEBVIEW_AUTOMATION=true.
import {readFile,writeFile,stat,mkdir,unlink} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';

const [command,...args]=process.argv.slice(2);
function option(name,fallback){const index=args.indexOf('--'+name);return index<0?fallback:args[index+1];}
const statePath=resolve(option('state',process.env.TABLETOP_DEBUG_STATE??'/tmp/tabletop-desktop-debug/session.json'));
async function wd(state,path,body,method=body===undefined?'GET':'POST'){
  const response=await fetch(state.url+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(45_000)});
  const data=await response.json();
  if(!response.ok||data.value?.error)throw Error(JSON.stringify(data.value));
  return data.value;
}
async function loadState(){
  const info=await stat(statePath);
  if(process.platform!=='win32'&&(info.mode&0o077||info.uid!==process.getuid()))throw Error('Debug session file must be private to this user');
  const state=JSON.parse(await readFile(statePath,'utf8'));
  const url=new URL(state.url);
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('Only local WebDriver connections are supported');
  return state;
}
async function evaluate(state,script,args=[]){return wd(state,`/session/${state.session}/execute/sync`,{script,args});}
const instrumentation=`
  if(!window.__tabletopDebug){
    const data=window.__tabletopDebug={events:[],errors:[]};
    for(const type of ['pointerdown','pointerup','keydown','keyup','wheel','paste'])
      window.addEventListener(type,event=>{
        const entry={type,trusted:event.isTrusted,target:event.target?.id||event.target?.tagName,
          key:event.key,button:event.button,ctrl:event.ctrlKey,shift:event.shiftKey,
          x:event.clientX,y:event.clientY};
        if(type==='paste')entry.types=[...event.clipboardData.types];
        data.events.push(entry);if(data.events.length>100)data.events.shift();
      },true);
    window.addEventListener('error',event=>{data.errors.push({message:event.message,file:event.filename,line:event.lineno});if(data.errors.length>50)data.errors.shift();});
    window.addEventListener('unhandledrejection',event=>{data.errors.push({message:String(event.reason)});if(data.errors.length>50)data.errors.shift();});
  }
  return true;
`;
try{
  if(command==='start'){
    const url=option('url','http://127.0.0.1:18474'),binary=option('binary');
    if(!binary)throw Error('start requires --binary /absolute/path/to/tabletop-desktop');
    const parsed=new URL(url);if(parsed.protocol!=='http:'||parsed.hostname!=='127.0.0.1')throw Error('Use a loopback driver');
    try{await stat(statePath);throw Error('A session file already exists; use inspect or choose another --state path');}
    catch(error){if(error.code!=='ENOENT')throw error;}
    await mkdir(dirname(statePath),{recursive:true,mode:0o700});
    const result=await wd({url},'/session',{capabilities:{alwaysMatch:{'webkitgtk:browserOptions':{binary:resolve(binary)}}}});
    const state={url,session:result.sessionId,connection:option('connection')};
    // Save immediately so a failed readiness check never strands a running window.
    await writeFile(statePath,JSON.stringify(state),{mode:0o600,flag:'wx'});
    await evaluate(state,instrumentation);
    console.log(JSON.stringify({sessionFile:statePath,capabilities:result.capabilities}));
  }else{
    const state=await loadState();
    if(command==='capture'){
      const path=resolve(option('out','/tmp/tabletop-desktop-debug.png'));
      const png=await wd(state,`/session/${state.session}/screenshot`);
      await writeFile(path,Buffer.from(png,'base64'),{mode:0o600});console.log(JSON.stringify({path}));
    }else if(command==='eval'){
      const file=option('file');if(!file)throw Error('eval requires --file /path/to/script.js');
      console.log(JSON.stringify(await evaluate(state,await readFile(file,'utf8'))));
    }else if(command==='actions'){
      const file=option('file');if(!file)throw Error('actions requires --file /path/to/actions.json');
      const actions=JSON.parse(await readFile(file,'utf8'));
      if(args.includes('--css-coordinates')){
        const scale=await evaluate(state,'return devicePixelRatio');
        // Explicit workaround for the observed Linux fractional-scale driver issue.
        // Raw WebDriver coordinates remain the default; do not assume all ports need it.
        for(const source of actions.actions??[])for(const action of source.actions??[]){
          if(['pointerMove','scroll'].includes(action.type)&&(!action.origin||action.origin==='viewport')){
            action.x=Math.round(action.x*scale);action.y=Math.round(action.y*scale);
          }
        }
      }
      try{console.log(JSON.stringify(await wd(state,`/session/${state.session}/actions`,actions)));}
      finally{await wd(state,`/session/${state.session}/actions`,undefined,'DELETE');}
    }else if(command==='inspect'){
      await evaluate(state,instrumentation);
      console.log(JSON.stringify(await evaluate(state,`return {
        title:document.title,mode:document.documentElement.dataset.appMode,
        connection:document.querySelector('#connection')?.textContent,
        viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},
        font:getComputedStyle(document.documentElement).fontFamily,
        active:{tag:document.activeElement?.tagName,id:document.activeElement?.id},
        objects:document.querySelectorAll('#objects > [data-id]').length,
        debug:window.__tabletopDebug
      };`)));
    }else if(command==='stop'){
      await wd(state,`/session/${state.session}`,undefined,'DELETE');
      await unlink(statePath);console.log(JSON.stringify({stopped:true}));
    }else throw Error('Commands: start, inspect, capture, eval, actions, stop');
  }
}catch(error){console.error(error.message);process.exitCode=1;}
