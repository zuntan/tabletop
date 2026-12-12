import {readFile,lstat} from 'node:fs/promises';
import {join,posix} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

export function safePackagePath(path){
  if(typeof path!=='string'||!path||path==='.'||/^[a-z]:/i.test(path)||path.includes('\\')||path.includes('\0')||posix.isAbsolute(path)||posix.normalize(path)!==path||path==='..'||path.startsWith('../'))throw Error(`Unsafe package path: ${path}`);
  return path;
}

/** Maintainer builds use Git's tracked inputs, never recursive public copies. */
export async function npmPackagePlan(root){
  const read=async path=>JSON.parse(await readFile(join(root,path),'utf8'));
  const pkg=await read('package.json'),lock=await read('package-lock.json'),names=await read('dist-server/dependencies.json');
  const dependencies=Object.fromEntries(names.map(name=>{
    const entry=lock.packages[`node_modules/${name}`];
    if(!pkg.dependencies[name]||!entry?.version||entry.dev)throw Error(`Missing locked runtime dependency: ${name}`);
    return [name,entry.version];
  }));
  const manifest={name:'@zuntan/tabletop',version:pkg.version,description:'A shared visual desk for people and AI, connected through MCP.',
    license:'MIT',type:'module',bin:{'tabletop-browser':'dist-server/server.js'},engines:{node:'>=22.12.0'},
    repository:{type:'git',url:'git+https://github.com/zuntan/tabletop.git'},homepage:'https://github.com/zuntan/tabletop',
    bugs:{url:'https://github.com/zuntan/tabletop/issues'},publishConfig:{access:'public'},
    files:['dist/','dist-server/','docs/help/','public/props/','INSTALL.md','INSTALL_en.md'],dependencies,bundleDependencies:names};
  const packages=Object.fromEntries(Object.entries(lock.packages).filter(([path,entry])=>path&&!entry.dev));
  const runtimeLock={name:manifest.name,version:manifest.version,lockfileVersion:3,requires:true,
    packages:{'':{name:manifest.name,version:manifest.version,license:manifest.license,dependencies,bin:manifest.bin,engines:manifest.engines},...packages}};
  const {stdout}=await promisify(execFile)('git',['ls-files','-z','--','public','docs/help','LICENSE','docs/npm/README.md'],{cwd:root,maxBuffer:4*1024*1024});
  const tracked=stdout.split('\0').filter(Boolean),files=new Map();
  const add=(target,source=target)=>{files.set(safePackagePath(target),safePackagePath(source));};
  add('dist/index.html');add('dist-server/server.js');add('LICENSE');
  const assets=await read('dist/.vite/manifest.json');
  for(const entry of Object.values(assets))for(const path of [entry.file,...(entry.css??[]),...(entry.assets??[])])add(`dist/${safePackagePath(path)}`);
  for(const path of tracked){
    if(path.startsWith('public/'))add(`dist/${path.slice(7)}`);
    if(path.startsWith('docs/help/')||path.startsWith('public/props/'))add(path);
  }
  if(!tracked.includes('docs/npm/README.md'))throw Error('npm README must be a tracked source input');
  for(const path of ['README.md','INSTALL.md','INSTALL_en.md'])add(path,'docs/npm/README.md');
  for(const source of files.values())if(!(await lstat(join(root,source))).isFile())throw Error(`Package input is not a regular file: ${source}`);
  return {manifest,runtimeLock,files};
}
