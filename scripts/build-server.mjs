import {build} from 'vite';
import {readFile,writeFile,chmod} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {builtinModules} from 'node:module';

const root=fileURLToPath(new URL('../',import.meta.url));
const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const dependencies=new Set();
const builtins=new Set(builtinModules.map(name=>name.replace(/^node:/,'')));
await build({root,configFile:false,publicDir:false,build:{ssr:'src/server.ts',outDir:'dist-server',target:'node22',
  emptyOutDir:true,minify:false,rollupOptions:{output:{entryFileNames:'server.js',
    banner:'#!/usr/bin/env node\n/*! Tabletop — third-party notices: ../dist/licenses/THIRD_PARTY_NOTICES.txt */'}}},
  ssr:{external:Object.keys(pkg.dependencies)},plugins:[{name:'runtime-dependency-list',generateBundle(_options,bundle){
    const files=new Set(Object.keys(bundle));
    for(const chunk of Object.values(bundle))if(chunk.type==='chunk')for(const id of [...chunk.imports,...chunk.dynamicImports]){
      if(files.has(id)||id.startsWith('node:')||builtins.has(id))continue;
      const name=id.startsWith('@')?id.split('/').slice(0,2).join('/'):id.split('/')[0];
      if(!pkg.dependencies[name])throw Error(`Undeclared server dependency: ${id}`);
      dependencies.add(name);
    }
  }}]});
await writeFile(new URL('../dist-server/dependencies.json',import.meta.url),JSON.stringify([...dependencies].sort(),null,2)+'\n');
await chmod(new URL('../dist-server/server.js',import.meta.url),0o755);
