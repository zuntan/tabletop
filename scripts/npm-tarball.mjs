import {list} from 'tar';
import {createHash} from 'node:crypto';
import {safePackagePath} from './npm-package-layout.mjs';

export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

/** Read only: reject duplicate paths, links and unexpected archive members. */
export async function tarballHashes(archive){
  const files=new Map();let total=0;
  await list({file:archive,strict:true,onEntry:async entry=>{
    const path=entry.path.replace(/\/$/,'');
    if(path==='package'&&entry.type==='Directory')return;
    if(!path.startsWith('package/'))throw Error(`Unexpected archive root: ${path}`);
    const relative=safePackagePath(path.slice(8));
    if(entry.type==='Directory')return;
    if(entry.type!=='File'||files.has(relative))throw Error(`Unsupported or duplicate archive entry: ${path}`);
    total+=entry.size;if(total>256*1024*1024||files.size>=20000)throw Error('npm package exceeds verification limits');
    const hash=createHash('sha256');for await(const chunk of entry.body)hash.update(chunk);
    files.set(relative,hash.digest('hex'));
  }});
  return files;
}

export function verifyPackageHashes(actual,expected){
  for(const [path,hash] of actual){
    if(!expected.has(path))throw Error(`Unexpected package file: ${path}`);
    if(expected.get(path)!==hash)throw Error(`Different package file: ${path}`);
  }
  for(const path of expected.keys())if(!actual.has(path))throw Error(`Missing package file: ${path}`);
}
