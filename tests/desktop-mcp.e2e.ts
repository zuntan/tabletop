import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

const binaries=[['headless',process.env.TABLETOP_MCP_BINARY],['desktop',process.env.TABLETOP_DESKTOP_BINARY]] as const;
for(const [kind,binary] of binaries)test(`Rust ${kind} executable serves MCP without a display and keeps endpoint changes in memory`,{timeout:30_000,skip:!binary},async()=>{
  const home=await mkdtemp(join(tmpdir(),'tabletop-mcp-home-'));
  const environment=Object.fromEntries(Object.entries(process.env).filter((entry):entry is [string,string]=>entry[1]!==undefined));
  const transport=new StdioClientTransport({cwd:home,command:resolve(binary!),args:['--mcp','--connect','tcp://127.0.0.1:44318'],
    env:{...environment,HOME:home,XDG_CONFIG_HOME:join(home,'config'),XDG_DATA_HOME:join(home,'data'),DISPLAY:'',WAYLAND_DISPLAY:'',GDK_BACKEND:'no-display'},stderr:'pipe'});
  let stderr='';transport.stderr?.on('data',data=>{stderr+=String(data);});
  const client=new Client({name:'desktop-mcp-smoke',version:'1'});
  try{
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.name,'tabletop-app');assert.equal(client.getServerVersion()?.version,'0.6.0');
    const tools=(await client.listTools()).tools;
    assert.deepEqual(tools.map(tool=>tool.name).sort(),[
      'app_connect','app_connection_set','desk_connection_info','desk_connections',
      ...('stamp_patterns prop_list prop_get help ui_get ui_set open import export save load asset_read asset_import raster pdf summary list get state context settings changes execute undo redo selection select point lock fit camera_get camera_move pin_fit wayfinder_start text_measure text_selection_read text_select text_list_read text_list_get text_list_set').split(' ').map(name=>'desk_'+name)
    ].sort());
    async function call(name:string,args:Record<string,unknown>={}){
      const result=await client.callTool({name,arguments:args});assert.notEqual(result.isError,true,JSON.stringify(result));
      return JSON.parse((result.content as {text:string}[])[0].text);
    }
    assert.equal((await call('desk_connection_info')).endpoint,'tcp://127.0.0.1:44318');
    const help=async(topic?:string)=>{
      const r=await client.callTool({name:'desk_help',arguments:topic===undefined?{}:{topic}});
      assert.notEqual(r.isError,true,topic);
      return (r.content as {text:string}[])[0].text;
    };
    const index=await help();
    assert.equal(await help('index'),index);
    assert.equal(tools.find(t=>t.name==='desk_help')?.annotations?.readOnlyHint,true);
    const topics=Array.from(index.matchAll(/^- ([a-z-]+):/gm),m=>m[1]);
    assert.deepEqual(topics.sort(),['card-splitting','colors','desk-connections','desk-files','mermaid-imitation','rulers','wayfinder','wireloom']);
    for(const topic of topics){
      const manual=await help(topic);
      assert.match(manual,/^# /);
      assert.doesNotMatch(manual,/desk_(?:bell_wait|message|pairing_open|port_set)/);
      if(topic==='desk-connections')assert.match(manual,/app_connect/);
      if(topic==='desk-files')assert.match(manual,/expectedSessionId/);
    }
    for(const topic of ['bell-conversation','../server.ts']){
      const result=await client.callTool({name:'desk_help',arguments:{topic}}).catch((error:unknown)=>{
        assert.equal((error as {code:number}).code,-32602);return null;
      });
      assert.ok(result===null||result.isError);
    }
    const {patterns}=await call('desk_stamp_patterns');
    assert.equal(patterns.find((p:{id:string})=>p.id==='done_ja').caption,'済');
    const {presets}=await call('desk_prop_list');
    const prop=await call('desk_prop_get',{id:presets[0].id});
    assert.match(prop.svg,/<svg/);
    assert.equal(prop.id,presets[0].id);
    for(const id of ['','../server.ts','unknown','x'.repeat(101)]){
      assert.equal((await client.callTool({name:'desk_prop_get',arguments:{id}})).isError,true);
    }
    const denied=await client.callTool({name:'app_connection_set',arguments:{uri:'tcp://192.168.1.20:4318'}});
    assert.equal(denied.isError,true);assert.equal((await call('desk_connection_info')).endpoint,'tcp://127.0.0.1:44318');
    assert.equal((await call('app_connection_set',{uri:'tcp://127.0.0.1:44319'})).endpoint,'tcp://127.0.0.1:44319');
    const info=await call('desk_connection_info');
    assert.equal(info.endpoint,'tcp://127.0.0.1:44319');assert.equal(info.connected,false);assert.equal(info.connectionSupported,true);
    assert.deepEqual((await call('desk_connections')).desks,[]);
    assert.deepEqual(await readdir(home),[],'Connection settings must not create local configuration or authentication files');
    let memoryKb:number|undefined;
    if(process.platform==='linux'&&transport.pid){
      const status=await readFile(`/proc/${transport.pid}/status`,'utf8');memoryKb=Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1]);
    }
    console.log(JSON.stringify({kind,tools:tools.length,displayRequired:false,filesCreated:0,idleRssKb:memoryKb,stderrLength:stderr.length}));
    assert.equal(stderr,'');
  }finally{
    try{await client.close();await transport.close();assert.deepEqual(await readdir(home),[],'No settings should be persisted on shutdown');}
    finally{await rm(home,{recursive:true,force:true});}
  }
});
