import {after} from 'node:test';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';

export const configId='io.github.zuntan.tabletop';

export async function testPort(){
  const listener=createServer();
  listener.listen(0,'127.0.0.1');await once(listener,'listening');
  const port=(listener.address() as {port:number}).port;
  await new Promise<void>(resolve=>listener.close(()=>resolve()));
  return port;
}

/** Tests must never share a desktop profile, WebKit storage or listener with the user. */
export async function desktopProfile(port=0){
  const home=await mkdtemp(join(tmpdir(),'tabletop-profile-'));
  after(()=>rm(home,{recursive:true,force:true,maxRetries:3}));
  await mkdir(join(home,configId));
  await writeFile(join(home,configId,'settings.toml'),'# Desktop test profile\nport = '+(port||await testPort())+'\ntheme = "light"\n');
  return {XDG_CONFIG_HOME:home,XDG_DATA_HOME:home,XDG_CACHE_HOME:home,TAURI_WEBVIEW_AUTOMATION:'true'};
}
