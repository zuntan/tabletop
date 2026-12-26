// Run from the project root, with the release EXE and a fresh output directory.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {Desk} from '../src/model';
import {decodeDeskFile, encodeDeskFile} from '../src/desk-file';
import wireloom from '../src/vendor/wireloom/index.js';

const [exe,out] = process.argv.slice(2);
assert(exe && out, 'Usage: node --import tsx scripts/package-windows.ts <tabletop.exe> <new directory>');
const target = 'x86_64-pc-windows-msvc';
const {version} = JSON.parse(readFileSync('src-tauri/tauri.conf.json','utf8'));
const name = `tabletop-v${version}-windows-x64`;
const commit = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();

function verifyExe() {
  const pe = readFileSync(exe);
  const header = pe.readUInt32LE(0x3c);
  assert.equal(pe.readUInt16LE(0),0x5a4d,'MZ');
  assert.equal(pe.readUInt32LE(header),0x4550,'PE');
  assert.equal(pe.readUInt16LE(header+4),0x8664,'x64');
  assert.equal(pe.readUInt16LE(header+24),0x20b,'PE32+');
  assert.equal(pe.readUInt16LE(header+24+68),2,'Windows GUI subsystem');

  // The Windows resource compiler keeps each PNG from the ICO as an RT_ICON.
  const ico = readFileSync('src-tauri/icons/icon.ico');
  const sizes = [];
  for(let i=0;i<ico.readUInt16LE(4);i++){
    const entry = 6+16*i;
    const size = ico[entry] || 256;
    const bytes = ico.readUInt32LE(entry+8);
    const start = ico.readUInt32LE(entry+12);
    assert.equal(ico[entry],ico[entry+1]);
    assert(bytes>0 && start+bytes<=ico.length && pe.includes(ico.subarray(start,start+bytes)),`Missing ${size}px icon`);
    sizes.push(size);
  }
  assert.deepEqual(sizes.sort((a,b)=>a-b),[16,24,32,48,64,128,256]);
  console.log('Windows x64 GUI, embedded icons (px):',sizes.join(', '));
}

async function sampleDesk() {
  const desk = new Desk();
  const src = 'data:image/png;base64,' + readFileSync('src-tauri/icons/256x256.png').toString('base64');
  const wireloomSource = 'window "表示の確認":\n  panel:\n    checkbox "日本語のラベル" checked\n    button "保存" primary';
  assert.match((await wireloom.render('windows-check',wireloomSource)).svg,/<svg/);
  desk.execute({snap:'exact',operations:[
    {kind:'desk_rename',name:'Windows 動作確認'},
    {kind:'add',object:{id:'logo',type:'image',x:0,y:0,width:112,height:112,src}},
    {kind:'add',object:{id:'title',type:'text',x:136,y:0,width:784,height:112,fill:'#e0f2fe',stroke:'#7dd3fc',fontSize:20,
      text:'# Tabletop  ·  Windows\nカードを動かして、いつもの操作を試してみましょう。'}},
    {kind:'add',object:{id:'check',type:'text',x:0,y:136,width:448,height:408,fill:'#ecfdf5',stroke:'#6ee7b7',fontSize:20,
      text:'## 操作チェック\n\n- [ ] 日本語を入力・変換する\n- [ ] コピーしてから Ctrl+Z で戻す\n- [ ] 画像を貼り付ける\n- [ ] 拡大・縮小してカードを動かす\n- [ ] パネルを切り離して戻す\n- [ ] 別名で保存し、開き直す\n\n**メモ**\n\nここをダブルクリックして編集できます。'}},
    {kind:'add',object:{id:'flow',type:'mermaid',x:472,y:136,width:448,height:140,text:'Mermaid',
      mermaidSource:'flowchart LR\n A[開く] --> B[編集] --> C[保存]'}},
    {kind:'add',object:{id:'ui',type:'wireloom',x:472,y:300,width:448,height:244,text:'Wireloom',wireloomSource}},
  ]});
  const bytes = await encodeDeskFile(desk);
  const restored = await decodeDeskFile(bytes);
  assert.deepEqual(restored.warnings,[]);
  assert.deepEqual(restored.objects.map(o=>o.id),['logo','title','check','flow','ui']);
  assert.equal(restored.objects[0].src,src);
  return bytes;
}

function rustNotices() {
  const metadata = JSON.parse(execFileSync('cargo',['metadata','--locked','--format-version','1',
    '--filter-platform',target,'--manifest-path','src-tauri/Cargo.toml'],{encoding:'utf8',maxBuffer:32*1024*1024}));
  const root = join(out,'licenses','rust');
  mkdirSync(root,{recursive:true});
  const index = [];
  for(const pkg of metadata.packages){
    if(pkg.id===metadata.resolve.root){
      assert.equal(pkg.version,version);
      continue;
    }
    const id = pkg.name+'-'+pkg.version;
    const dir = dirname(pkg.manifest_path);
    const dest = join(root,id);
    const files = readdirSync(dir).filter(f=>/^(licen[cs]e|notice|copying|copyright|unlicense)/i.test(f));
    if(pkg.license_file && !files.includes(pkg.license_file))files.push(pkg.license_file);
    for(const file of files){
      cpSync(join(dir,file),join(dest,basename(file)),{recursive:true});
    }
    // Keep the upstream source too for MPL crates and crates lacking a top-level notice.
    if(pkg.source && (!files.length || /MPL-2\.0/.test(pkg.license||''))){
      const archive = resolve(dir,'../../../cache',basename(dirname(dir)),id+'.crate');
      copyFileSync(archive,join(root,id+'.crate'));
    }
    index.push([id,pkg.license||pkg.license_file,pkg.repository].join('\t'));
  }
  writeFileSync(join(root,'INDEX.txt'),index.sort().join('\r\n')+'\r\n');
  const rustDoc = join(execFileSync('rustc',['--print','sysroot'],{encoding:'utf8'}).trim(),'share/doc/rust');
  for(const file of ['COPYRIGHT-library.html','licenses']){
    if(existsSync(join(rustDoc,file)))cpSync(join(rustDoc,file),join(root,'rust-std',file),{recursive:true});
  }
  console.log('Windows Rust dependency notices:',index.length);
}

verifyExe();
const sample = await sampleDesk();
mkdirSync(dirname(out),{recursive:true});
mkdirSync(out); // Never include a previous build or other files in the artifact.
copyFileSync(exe,join(out,'tabletop.exe'));
const loader = join(dirname(exe),'WebView2Loader.dll');
if(existsSync(loader))copyFileSync(loader,join(out,'WebView2Loader.dll'));
copyFileSync('LICENSE',join(out,'LICENSE'));
cpSync('dist-desktop/licenses',join(out,'licenses'),{recursive:true});
rustNotices();
writeFileSync(join(out,'windows-check.tabletop'),sample);
const readme = readFileSync('scripts/windows-check.txt','utf8').replace(/\r?\n/g,'\r\n');
writeFileSync(join(out,'README.txt'),`\uFEFFTabletop Desktop Edition v${version}   Windows x64\r\n${commit}\r\n\r\n${readme}`);
const hashes = readdirSync(out,{withFileTypes:true}).filter(f=>f.isFile()).map(f=>
  createHash('sha256').update(readFileSync(join(out,f.name))).digest('hex')+'  '+f.name);
writeFileSync(join(out,'SHA256SUMS.txt'),hashes.join('\r\n')+'\r\n');
console.log(name,commit,hashes);
if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'name='+name+'\n');
