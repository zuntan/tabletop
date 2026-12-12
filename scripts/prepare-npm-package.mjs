import {readFile,writeFile,mkdir,rm,cp,chmod,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {dirname,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const root=fileURLToPath(new URL('../',import.meta.url)),target=join(root,'npm-package');
const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
const lock=JSON.parse(await readFile(join(root,'package-lock.json'),'utf8'));
const names=JSON.parse(await readFile(join(root,'dist-server/dependencies.json'),'utf8'));
const dependencies=Object.fromEntries(names.map(name=>{
  const entry=lock.packages[`node_modules/${name}`];
  if(!pkg.dependencies[name]||!entry?.version||entry.dev)throw Error(`Missing locked runtime dependency: ${name}`);
  return [name,entry.version];
}));
for(const file of ['dist/index.html','dist-server/server.js','docs/npm/README.md'])await stat(join(root,file));
const manifest={name:'@zuntan/tabletop',version:pkg.version,description:'A shared visual desk for people and AI, connected through MCP.',
  license:'MIT',type:'module',bin:{'tabletop-browser':'dist-server/server.js'},engines:{node:'>=22.12.0'},
  repository:{type:'git',url:'git+https://github.com/zuntan/tabletop.git'},homepage:'https://github.com/zuntan/tabletop',
  bugs:{url:'https://github.com/zuntan/tabletop/issues'},publishConfig:{access:'public'},
  files:['dist/','dist-server/','docs/help/','public/props/','INSTALL.md','INSTALL_en.md'],dependencies,bundleDependencies:names};
// Install the runtime closure with npm ci, then bundle it. Consumers receive
// the reviewed bytes rather than resolving transitive version ranges again.
const packages=Object.fromEntries(Object.entries(lock.packages).filter(([path,entry])=>path&&!entry.dev));
const runtimeLock={name:manifest.name,version:manifest.version,lockfileVersion:3,requires:true,
  packages:{'':{name:manifest.name,version:manifest.version,license:manifest.license,dependencies,bin:manifest.bin,engines:manifest.engines},...packages}};
await rm(target,{recursive:true,force:true});await mkdir(target,{recursive:true});
for(const file of ['dist','dist-server','docs/help','public/props','LICENSE'])await cp(join(root,file),join(target,file),{recursive:true});
await rm(join(target,'dist-server/dependencies.json'));
await cp(join(root,'docs/npm/README.md'),join(target,'README.md'));
await cp(join(root,'docs/npm/README.md'),join(target,'INSTALL.md'));
await cp(join(root,'docs/npm/README.md'),join(target,'INSTALL_en.md'));
await writeFile(join(target,'package.json'),JSON.stringify(manifest,null,2)+'\n');
await writeFile(join(target,'package-lock.json'),JSON.stringify(runtimeLock,null,2)+'\n');
const npm=process.env.npm_execpath??resolve(dirname(process.execPath),process.platform==='win32'?'node_modules/npm/bin/npm-cli.js':'../lib/node_modules/npm/bin/npm-cli.js');
const installed=await promisify(execFile)(process.execPath,[npm,'ci','--prefix',target,'--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{maxBuffer:4*1024*1024});
process.stderr.write(installed.stderr);
await chmod(join(target,'dist-server/server.js'),0o755);
await mkdir(join(root,'release-artifacts'),{recursive:true});
console.log(`Prepared ${manifest.name}@${manifest.version}; ${names.length} bundled runtime roots; no install scripts.`);
