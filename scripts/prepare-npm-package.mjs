import {writeFile,mkdir,rm,cp,chmod} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {dirname,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {npmPackagePlan} from './npm-package-layout.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),target=join(root,'npm-package');
const {manifest,runtimeLock,files}=await npmPackagePlan(root);
await rm(target,{recursive:true,force:true});await mkdir(target,{recursive:true});
for(const [destination,source] of files){
  await mkdir(dirname(join(target,destination)),{recursive:true});
  await cp(join(root,source),join(target,destination));
}
await writeFile(join(target,'package.json'),JSON.stringify(manifest,null,2)+'\n');
await writeFile(join(target,'package-lock.json'),JSON.stringify(runtimeLock,null,2)+'\n');
const npm=process.env.npm_execpath??resolve(dirname(process.execPath),process.platform==='win32'?'node_modules/npm/bin/npm-cli.js':'../lib/node_modules/npm/bin/npm-cli.js');
const installed=await promisify(execFile)(process.execPath,[npm,'ci','--prefix',target,'--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{maxBuffer:4*1024*1024});
process.stderr.write(installed.stderr);
await chmod(join(target,'dist-server/server.js'),0o755);
await mkdir(join(root,'release-artifacts'),{recursive:true});
console.log(`Prepared ${manifest.name}@${manifest.version}; ${manifest.bundleDependencies.length} bundled runtime roots; no install scripts.`);
