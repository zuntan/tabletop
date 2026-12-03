import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listItem,textMatches,searchTextDocuments} from '../src/text-list';
import {textListSetSchema,textListGetSchema} from '../src/text-list-input';
import {Desk,dispatch} from '../src/model';

test('literal case-insensitive matches preserve original UTF-16 coordinates and spelling',()=>{
 const text='😀 API api aPi [a.*] İ i K k';
 const api=[...textMatches(text,'api')];assert.deepEqual(api.map(r=>text.slice(r.start,r.end)),['API','api','aPi']);
 assert.equal(api[0].start,3);
 assert.deepEqual([...textMatches(text,'[a.*]')],[{start:15,end:20}]);
 assert.equal([...textMatches(text,'i')].every(r=>text.slice(r.start,r.end).length===1),true);
 assert.deepEqual([...textMatches(text,'')],[]);
 assert.deepEqual([...textMatches('aaaa','aa')],[{start:0,end:2},{start:2,end:4}]);
});
test('result cap distinguishes exactly 200 matches from a truncated list and retains supplied document order',()=>{
 const docs=[{id:'b',kind:'text' as const,text:'hit '.repeat(199)},{id:'a',kind:'mermaid' as const,text:'HIT'}];
 const exact=searchTextDocuments(docs,'hit');assert.equal(exact.items.length,200);assert.equal(exact.truncated,false);
 assert.equal(exact.items[0].id,'b');assert.equal(exact.items[199].id,'a');assert.equal(exact.items[199].original,'HIT');
 const over=searchTextDocuments([...docs,{id:'c',kind:'wireloom',text:'hit'}],'hit');assert.equal(over.truncated,true);assert.equal(over.items.length,200);
});
test('snippets retain matches, only mark omitted sides, and bound unusually long text',()=>{
 const short=listItem({id:'a',kind:'text',text:'hit'},0,3);assert.deepEqual(short.snippet,{before:'',match:'hit',after:'',leading:false,trailing:false});
 const text='a'.repeat(40)+'MATCH'+'b'.repeat(40),item=listItem({id:'a',kind:'text',text},40,45);
 assert.equal(item.snippet.before.length,24);assert.equal(item.snippet.after.length,24);assert.equal(item.snippet.leading,true);assert.equal(item.snippet.trailing,true);
 const long=listItem({id:'a',kind:'text',text:'x'.repeat(1000)},0,1000);assert.equal(long.original.length,1000);assert.equal(long.snippet.match.length,80);assert.equal(long.snippet.trailing,true);
 assert.throws(()=>listItem({id:'a',kind:'text',text:'abc'},0,4));
 assert.throws(()=>listItem({id:'a',kind:'text',text:'😀'},0,1));
});
test('arbitrary list schema validates complete sets and unambiguous clearing',()=>{
 const entry={id:'a',start:0,end:1,contentToken:'f01f9de3-11bc-4ddd-82b7-90bd064609e6'};
 assert.equal(textListSetSchema.parse({action:'set',listNumber:1,title:' Notes ',items:[entry]}).title,'Notes');
 assert.equal(textListSetSchema.safeParse({action:'set',listNumber:1,title:'Notes',items:[{...entry,end:0}]}).success,false);
 assert.equal(textListSetSchema.safeParse({action:'set',listNumber:1,title:'Notes',items:Array(201).fill(entry)}).success,false);
 assert.equal(textListSetSchema.safeParse({action:'clear',listNumber:1,items:[]}).success,false);
 assert.equal(textListSetSchema.safeParse({action:'clear',listNumber:1}).success,true);
});
test('dispatch validates lists before bridge execution without editing the document',()=>{
 const desk=new Desk(),revision=desk.revision;let calls=0;
 const bridge={textList:{read:(ids:string[])=>({ids}),get:(input:unknown)=>({input}),set:()=>{calls++;return{count:0};}}};
 assert.deepEqual(dispatch(desk,{method:'text_list_read',ids:['a']},undefined,undefined,undefined,undefined,undefined,undefined,bridge),{ids:['a']});
 assert.throws(()=>dispatch(desk,{method:'text_list_set',action:'clear',listNumber:1,items:[]},undefined,undefined,undefined,undefined,undefined,undefined,bridge));assert.equal(calls,0);
 dispatch(desk,{method:'text_list_set',action:'clear',listNumber:1},undefined,undefined,undefined,undefined,undefined,undefined,bridge);assert.equal(calls,1);assert.equal(desk.revision,revision);
});

test('shared list numbers are explicit for mutation and optional for reading',()=>{
 assert.equal(textListSetSchema.safeParse({action:'clear'}).success,false);
 for(const listNumber of [0,4,1.5,'2']){
  assert.equal(textListSetSchema.safeParse({action:'clear',listNumber}).success,false);
  assert.equal(textListGetSchema.safeParse({listNumber}).success,false);
 }
 assert.deepEqual(textListGetSchema.parse({}),{});
 assert.deepEqual(textListGetSchema.parse({listNumber:3}),{listNumber:3});
 assert.equal(textListGetSchema.safeParse({listId:'do not gate'}).success,false);
 const desk=new Desk(),before=desk.snapshot();
 const bridge={textList:{read:()=>{},set:()=>{},get:(input:unknown)=>input}};
 assert.deepEqual(dispatch(desk,{method:'text_list_get',listNumber:2},undefined,undefined,undefined,undefined,undefined,undefined,bridge),{listNumber:2});
 assert.deepEqual(desk.snapshot(),before);
});
