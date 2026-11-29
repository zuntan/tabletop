import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Desk} from '../src/model';
import {encodeDeskFile,decodeDeskFile} from '../src/desk-file';
import {extractFormat,formatPatch,readFormatMemory} from '../src/format-style';
import {toneIds,toneArtwork,toneTarget} from '../src/tones';

test('tones persist through archive, clipboard-style copying and Undo; unsupported targets and unknown inputs reject atomically',async()=>{
 const desk=new Desk();desk.execute({operations:[{kind:'defaults_update',patch:{tone:'hearts'}},{kind:'add',object:{id:'a',type:'text'}},{kind:'add',object:{id:'line',type:'line'}},{kind:'add',object:{id:'ref',type:'link',deskPath:'/tmp/example.tabletop'}}]});
 assert.equal(desk.get('a').tone,'hearts');assert.equal(desk.get('line').tone,undefined);assert.equal(desk.get('ref').tone,undefined);
 desk.execute({operations:[{kind:'add',object:{...desk.get('a'),id:'copy'}},{kind:'update',id:'a',patch:{tone:'none'}}]});
 assert.equal(desk.get('copy').tone,'hearts');desk.undo();assert.equal(desk.get('a').tone,'hearts');desk.redo();
 const restored=new Desk();const decoded=await decodeDeskFile(await encodeDeskFile(desk));restored.replaceDocument({objects:decoded.objects,settings:decoded.settings});assert.equal(restored.get('copy').tone,'hearts');
 const rev=desk.revision;
 assert.throws(()=>desk.execute({operations:[{kind:'update',id:'a',patch:{tone:'stars'}},{kind:'update',id:'line',patch:{tone:'hearts'}}]}));
 assert.equal(desk.revision,rev);assert.equal(desk.get('a').tone,'none');
 assert.throws(()=>desk.execute({operations:[{kind:'update',id:'a',patch:{tone:'future-preset'}}]}));
 assert.throws(()=>desk.execute({operations:[{kind:'series_update',id:'series-1',patch:{tone:'hearts'} as never}]}));
});

test('format capture clears a tone from solid sources, transfers file paints, excludes QR and preserves legacy memories',()=>{
 const desk=new Desk();desk.execute({operations:[{kind:'add',object:{id:'a',type:'text',tone:'diamonds'}},{kind:'add',object:{id:'solid',type:'rect'}},{kind:'add',object:{id:'paper',type:'text',x:30,y:80,width:100,height:100}},{kind:'add',object:{id:'folder',type:'file',x:0,y:0,width:400,height:400,fileMembers:['paper'],fill:'#123456',stroke:'#abcdef',fillOpacity:.4,tone:'stars'}},{kind:'add',object:{id:'qr',type:'link',url:'https://example.com/',linkDisplay:'qr',tone:'hearts'}}]});
 const file=extractFormat(desk.get('folder'));assert.equal(file.fill,'#123456');assert.equal(file.stroke,'#abcdef');assert.equal(file.tone,'stars');
 assert.equal(formatPatch(file,'text').tone,'stars');assert.equal(formatPatch(file,'line').tone,undefined);
 assert.equal(extractFormat(desk.get('qr')).tone,undefined);assert.equal(formatPatch(file,'link',desk.get('qr')).tone,undefined);
 const solid=extractFormat(desk.get('solid'));assert.equal(solid.tone,'none');desk.execute({operations:[{kind:'update',id:'a',patch:formatPatch(solid,'text')}]});assert.equal(desk.get('a').tone,'none');
 const legacy=readFormatMemory(JSON.stringify({current:{fill:'red'},slots:[{stroke:'blue'},null,null]}));assert.equal(formatPatch(legacy.current,'text').tone,undefined);
 const future=readFormatMemory(JSON.stringify({current:{tone:'future-preset',fill:'red'},slots:[null,null,null]}));assert.equal(future.current.fill,'red');assert.equal(future.current.tone,'future-preset');
 const source={objects:desk.snapshot().map(o=>o.id==='a'?{...o,tone:'future-preset'}:o),settings:desk.settingsSnapshot()};desk.replaceDocument(source);assert.equal(desk.get('a').tone,'future-preset');
 desk.execute({operations:[{kind:'update',id:'a',patch:{x:123}}]});assert.equal(desk.get('a').tone,'future-preset');
});

test('palette order, target policy and staggered repeats match the agreed presets',()=>{
 assert.equal(toneIds.length,12);assert.deepEqual(toneIds.slice(3,7),['stars','triangles','diamonds','hearts']);
 for(const id of ['dots-fine','dots-coarse','stars','triangles','diamonds','hearts'] as const){const a=toneArtwork(id);assert.equal(a.height,a.width*2);}
 for(const type of ['text','rect','roundedRect','ellipse','diamond','parallelogram','cylinder','document','cloud','file','link'])assert.ok(toneTarget({type}));
 for(const type of ['line','label','clip','image','mermaid','wireloom','ruler','wayfinder'])assert.equal(toneTarget({type}),false);
 assert.equal(toneTarget({type:'link',deskPath:'/tmp/a.tabletop'}),false);assert.equal(toneTarget({type:'link',linkDisplay:'qr'}),false);
});

test('tone defaults do not block new pin series or desk references and unknown defaults do not block creation',async()=>{
 const {creationFormat}=await import('../src/format-style');
 for(const tone of ['none','stars'] as const){
  const desk=new Desk();desk.execute({operations:[{kind:'defaults_update',patch:{tone}},{kind:'series_add',series:{id:'new-series',name:'Pins'}}]});
  assert.equal('tone' in desk.settingsSnapshot().series.find(s=>s.id==='new-series')!,false);
  const defaults=desk.settingsSnapshot().defaults;
  const ref=creationFormat({tone},defaults,{type:'link',deskPath:'/tmp/ref.tabletop'});assert.equal(ref.tone,undefined);
  desk.execute({operations:[{kind:'add',object:{id:'ref',type:'link',...ref,deskPath:'/tmp/ref.tabletop'}}]});assert.equal(desk.get('ref').tone,undefined);
 }
 const desk=new Desk();const settings=desk.settingsSnapshot();settings.defaults.tone='future-preset';desk.replaceDocument({objects:[],settings});
 const appearance=creationFormat({tone:'hearts'},desk.settingsSnapshot().defaults,{type:'rect'});assert.equal(appearance.tone,undefined);
 desk.execute({operations:[{kind:'add',object:{id:'rect',type:'rect',...appearance}}]});assert.equal(desk.get('rect').tone,undefined);assert.equal(desk.settingsSnapshot().defaults.tone,'future-preset');
});

test('new-object formatting follows absent tone defaults after Undo rather than retaining the previous preset',async()=>{
 const {creationFormat}=await import('../src/format-style');
 const desk=new Desk();desk.execute({operations:[{kind:'defaults_update',patch:{tone:'stars'}}]});const style={tone:'stars',padding:30};desk.undo();
 const appearance=creationFormat(style,desk.settingsSnapshot().defaults,{type:'text'});assert.equal(appearance.tone,undefined);assert.equal(appearance.padding,30);
 desk.execute({operations:[{kind:'add',object:{id:'fresh',type:'text',...appearance}}]});assert.equal(desk.get('fresh').tone,undefined);
});
