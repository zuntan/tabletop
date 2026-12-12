import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {npmPackagePlan,safePackagePath} from './npm-package-layout.mjs';
import {digest,tarballHashes,verifyPackageHashes} from './npm-tarball.mjs';

/** Reference dependencies come from an independent npm ci, not npm-package/. */
export async function verifyNpmPackage(root,archive,npm,reference,env){
  const plan=await npmPackagePlan(root),expected=new Map();
  for(const [destination,source] of plan.files)expected.set(destination,digest(await readFile(join(root,source))));
  expected.set('package.json',digest(JSON.stringify(plan.manifest,null,2)+'\n'));
  await mkdir(reference,{recursive:true});
  const manifest={...plan.manifest,private:true,files:[],bin:undefined};
  const lock=structuredClone(plan.runtimeLock);delete lock.packages[''].bin;
  await writeFile(join(reference,'package.json'),JSON.stringify(manifest));
  await writeFile(join(reference,'package-lock.json'),JSON.stringify(lock));
  const exec=promisify(execFile);
  await exec(process.execPath,[npm,'ci','--prefix',reference,'--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{env,maxBuffer:4*1024*1024});
  const packed=await exec(process.execPath,[npm,'pack',reference,'--dry-run','--json','--ignore-scripts'],{env,maxBuffer:8*1024*1024});
  const metadata=JSON.parse(packed.stdout)[0];
  for(const file of metadata.files){
    const path=safePackagePath(file.path);
    if(path.startsWith('node_modules/'))expected.set(path,digest(await readFile(join(reference,path))));
  }
  const actual=await tarballHashes(archive);verifyPackageHashes(actual,expected);
  return {fileCount:actual.size,dependencyFileCount:[...expected.keys()].filter(path=>path.startsWith('node_modules/')).length};
}
