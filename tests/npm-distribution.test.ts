import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {create} from 'tar';
// @ts-expect-error Maintainer build module is JavaScript.
import {npmPackagePlan,safePackagePath} from '../scripts/npm-package-layout.mjs';
// @ts-expect-error Maintainer archive verifier is JavaScript.
import {tarballHashes,verifyPackageHashes} from '../scripts/npm-tarball.mjs';

test('npm candidate checks reject same-version dependency replacement and nested private files',async()=>{
  const root=await mkdtemp(join(tmpdir(),'tabletop-npm-tamper-'));
  try{
    const module=join(root,'package/node_modules/example');await mkdir(module,{recursive:true});
    await writeFile(join(module,'package.json'),'{"name":"example","version":"1.0.0"}');
    await writeFile(join(module,'index.js'),'export const original = true;');
    const archive=join(root,'candidate.tgz');
    const pack=()=>create({cwd:root,file:archive,gzip:true},['package']);
    await pack();const expected=await tarballHashes(archive);verifyPackageHashes(expected,expected);
    await writeFile(join(module,'index.js'),'export const replaced = true;');await pack();
    const changed=await tarballHashes(archive);
    assert.throws(()=>verifyPackageHashes(changed,expected),/Different package file: node_modules\/example\/index.js/);
    await writeFile(join(module,'index.js'),'export const original = true;');
    await mkdir(join(root,'package/dist'),{recursive:true});await writeFile(join(root,'package/dist/private.pem'),'secret');await pack();
    const leaked=await tarballHashes(archive);assert.throws(()=>verifyPackageHashes(leaked,expected),/Unexpected package file: dist\/private.pem/);
    await rm(join(root,'package/dist'),{recursive:true});await rm(join(module,'index.js'));await pack();
    const missing=await tarballHashes(archive);assert.throws(()=>verifyPackageHashes(missing,expected),/Missing package file/);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('npm first-party inputs exclude untracked public, help and server files',async()=>{
  const root=await mkdtemp(join(tmpdir(),'tabletop-npm-inputs-'));
  try{
    const files:Record<string,string>={
      'package.json':JSON.stringify({version:'0.5.1',dependencies:{}}),
      'package-lock.json':JSON.stringify({packages:{}}),
      'dist-server/dependencies.json':'[]','dist-server/server.js':'server',
      'dist/index.html':'<html></html>','dist/assets/app.js':'app',
      'dist/.vite/manifest.json':JSON.stringify({'index.html':{file:'assets/app.js'}}),
      'LICENSE':'MIT','docs/npm/README.md':'README','public/safe.txt':'public','dist/safe.txt':'public',
      'docs/help/index.md':'help','public/props/example.svg':'svg','dist/props/example.svg':'svg',
      'public/draft.tabletop':'private desk','dist/draft.tabletop':'private desk',
      'docs/help/private.env':'secret','dist-server/private.pem':'secret'
    };
    for(const [file,text] of Object.entries(files)){await mkdir(dirname(join(root,file)),{recursive:true});await writeFile(join(root,file),text);}
    execFileSync('git',['init'],{cwd:root,stdio:'pipe'});
    execFileSync('git',['add','LICENSE','docs/npm/README.md','public/safe.txt','public/props/example.svg','docs/help/index.md'],{cwd:root});
    const plan=await npmPackagePlan(root);
    for(const wanted of ['dist/index.html','dist/assets/app.js','dist/safe.txt','docs/help/index.md','public/props/example.svg'])assert.ok(plan.files.has(wanted),wanted);
    for(const privateFile of ['dist/draft.tabletop','docs/help/private.env','dist-server/private.pem'])assert.ok(!plan.files.has(privateFile),privateFile);
    for(const path of ['../secret','x/../secret','C:/secret','/secret','x\\secret'])assert.throws(()=>safePackagePath(path),/Unsafe package path/);
  }finally{await rm(root,{recursive:true,force:true});}
});
