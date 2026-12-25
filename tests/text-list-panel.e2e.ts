import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';

test('replacing a searching list cancels old row activation, and clear preserves independently activated text',{timeout:30_000},async()=>{
 const script=await build({stdin:{contents:"import {createTextListPanel} from './src/text-list-panel.ts'; import {createTextSelection} from './src/text-selection.ts'; Object.assign(window,{createTextListPanel,createTextSelection});",resolveDir:process.cwd()},write:false,bundle:true,loader:{'.css':'empty'},format:'iife'});
 const browser=await chromium.launch({headless:true,executablePath:process.env.TABLETOP_CHROME??'/usr/bin/google-chrome'});
 try{
  const page=await browser.newPage();
  await page.setContent('<div id="panel"></div><svg id="canvas"></svg><div id="cards"></div>');
  await page.addScriptTag({content:"window.__name = fn => fn;\n"+script.outputFiles[0].text});
  const result=await page.evaluate(async()=>{
   const runtime=window as any,el=(id:string)=>document.getElementById(id)!;
   const objects=[{id:'other',type:'text',text:'Other text'},{id:'old',type:'text',text:'OLD text'}];
   const nodes=new Map<string,HTMLDivElement>();
   for(const object of objects){
    const node=document.createElement('div'),host=document.createElement('div');host.className='markdown-text';host.textContent=object.text;
    node.append(host);el('cards').append(node);nodes.set(object.id,node);
   }
   const desk={documentGeneration:0,revision:1,sessionId:'test',get:(id:string)=>objects.find(o=>o.id===id)};
   const controls=runtime.createTextSelection(el('canvas'),{canStart:()=>true,enter:()=>true,announce:()=>{}});
   let finish=()=>{},cancelled=0;
   const panel=runtime.createTextListPanel(el('panel'),desk,{node:(id:string)=>nodes.get(id),objects:()=>objects,ready:()=>true,
    focus:()=>new Promise<void>(resolve=>{finish=resolve;}),cancelFocus:()=>{cancelled++;},controls,report:()=>{}});
   // Yield after every card, without relying on machine speed or large fixtures.
   let time=0;Object.defineProperty(performance,'now',{value:()=>time+=10,configurable:true});
   const run=(query:string)=>{(el('text-list-query') as HTMLInputElement).value=query;(el('text-list-search') as HTMLFormElement).requestSubmit();};
   const wait=async()=>{while((el('text-list-search').querySelector('button') as HTMLButtonElement).disabled)await new Promise(resolve=>setTimeout(resolve,0));};
   const click=()=>el('text-list-results').querySelector<HTMLButtonElement>('button')!.click();
   run('OLD');await wait();run('absent');
   const yielded=(el('text-list-search').querySelector('button') as HTMLButtonElement).disabled;
   click();await wait();finish();await Promise.resolve();
   const slot=panel.get({listNumber:1}).lists[0];
   const replaced={yielded,count:slot.count,selected:slot.selectedNumber,text:getSelection()!.toString(),active:el('canvas').dataset.textSelection??null,cancelled};
   const independent=[];
   for(const id of ['other','old']){
    run('OLD');await wait();click();finish();await Promise.resolve();
    const host=nodes.get(id)!.firstElementChild as HTMLElement,range=document.createRange();range.selectNodeContents(host);
    controls.activate(id,host,range);
    panel.set({action:'clear',listNumber:1});
    independent.push({id:el('canvas').dataset.textSelection,text:getSelection()!.toString()});
   }
   const reselected=[];
   for(const mode of ['all','range']){
    run('OLD');await wait();click();finish();await Promise.resolve();
    if(mode==='all')document.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true,cancelable:true}));
    else{
     const range=document.createRange(),node=nodes.get('old')!.firstElementChild!.firstChild!;
     range.setStart(node,4);range.setEnd(node,8);getSelection()!.removeAllRanges();getSelection()!.addRange(range);
    }
    panel.set({action:'clear',listNumber:1});
    reselected.push({id:el('canvas').dataset.textSelection,text:getSelection()!.toString()});
   }
   // A late keystroke from a floating view must not overwrite an unrelated replacement.
   run('OLD');await wait();
   const listId=panel.get({listNumber:1}).lists[0].listId;
   const replacement=panel.set({action:'set',listNumber:1,title:'Replacement',items:[]});
   const initialQuery=panel.uiSnapshot().lists[0].draftQuery,stale=[];
   for(const action of ['draft','search','choose','clear']){
    try{await panel.uiAction({action,listNumber:1,listId,query:'late',number:1});}
    catch(error){if(!String(error).includes('list changed'))throw error;stale.push(action);}
   }
   const current=panel.uiSnapshot().lists[0];
   return{replaced,independent,reselected,stale,unchanged:current.listId===replacement.listId&&current.draftQuery===initialQuery};
  });
  assert.deepEqual(result.stale,['draft','search','choose','clear']);
  assert.equal(result.unchanged,true);
  assert.deepEqual(result.replaced,{yielded:true,count:0,selected:null,text:'',active:null,cancelled:1});
  assert.deepEqual(result.independent,[{id:'other',text:'Other text'},{id:'old',text:'OLD text'}]);
  assert.deepEqual(result.reselected,[{id:'old',text:'OLD text'},{id:'old',text:'text'}]);
 }finally{await browser.close();}
});
