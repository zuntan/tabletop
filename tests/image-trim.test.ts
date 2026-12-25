import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Desk,objectSchema} from '../src/model';
import {trimSelection,applyTrim,trimCardSize,trimOperation,trimTarget,trimCanReplace} from '../src/image-trim';
const src='data:image/png;base64,aQ==';

test('pixel selections clamp, round and keep square ratios at all boundaries and directions',()=>{
 const size={width:400,height:300};
 assert.deepEqual(trimSelection({x:10.2,y:20.2},{x:100.8,y:80.9},size),{x:10,y:20,width:91,height:61});
 assert.deepEqual(trimSelection({x:390,y:290},{x:500,y:500},size,true),{x:390,y:290,width:10,height:10});
 assert.deepEqual(trimSelection({x:200,y:200},{x:-20,y:50},size,true),{x:50,y:50,width:150,height:150});
 assert.equal(trimSelection({x:10,y:10},{x:10,y:20},size),null);
 const crop=applyTrim({x:20,y:30,width:400,height:300},{x:10,y:20,width:200,height:100});assert.deepEqual(crop,{x:30,y:50,width:200,height:100});
 assert.throws(()=>applyTrim(crop,{x:0,y:0,width:201,height:10}));
});

test('display scale uses the contained original image, preserves one-pixel crops and ignores desk zoom',()=>{
 const image=objectSchema.parse({id:'a',type:'image',src,width:200,height:184,x:100,y:200});
 const natural={width:800,height:600},crop={x:30,y:50,width:200,height:100};
 assert.deepEqual(trimCardSize(image,natural,crop),{width:50,height:59});
 assert.deepEqual(trimCardSize({...image,width:500},natural,crop),{width:50,height:59});
 const tiny=trimCardSize(image,natural,{x:0,y:0,width:1,height:1});assert.equal(tiny.width,1);assert.equal(tiny.height,34.25);
 const copy=trimOperation(image,natural,crop,src,false,'copy');assert.equal(copy.kind,'add');if(copy.kind==='add'){assert.equal(copy.object.x,324);assert.equal(copy.object.y,200);}
 const replace=trimOperation(image,natural,crop,src,true,'ignored');assert.equal(replace.kind,'update');if(replace.kind==='update'){assert.equal(replace.id,'a');assert.equal(replace.patch.x,undefined);assert.equal(replace.patch.width,50);}
});

test('trim target and replacement policy reject cutout history and protect filed/locked images',()=>{
 const image=objectSchema.parse({id:'a',type:'image',src});
 assert.ok(trimTarget(image));assert.equal(trimTarget({...image,type:'svg'}),false);
 assert.equal(trimTarget({...image,height:34}),false);
 assert.equal(trimTarget({...image,height:35}),true);
 for(const enabled of [true,false])assert.equal(trimTarget({...image,cutout:{enabled,path:'M0 0H1V1H0Z',source:{x:0,y:0,width:1,height:1},layout:{width:180,height:66}}}),false);
 assert.equal(trimCanReplace({...image,locked:true},[]),false);
 const file=objectSchema.parse({id:'file',type:'file',fileMembers:['a']});assert.equal(trimCanReplace(image,[file,image]),false);
 const desk=new Desk();desk.execute({operations:[{kind:'add',object:{...image,id:'a'}},{kind:'add',object:{id:'clip',type:'clip',clipMembers:['a']}}]});
 assert.equal(trimCanReplace(desk.get('a'),desk.snapshot()),true);
});
