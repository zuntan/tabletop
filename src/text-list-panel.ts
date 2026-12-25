import type {Desk,DeskObject} from './model';
import {textPositionMap} from './text-position-map';
import {randomUuid} from './portable-crypto';
import {listItem,searchTextDocuments,type TextListItem,type TextListKind} from './text-list';
import {TEXT_LIST_LIMIT,TEXT_LIST_COUNT,textListGetSchema,textListSetSchema,type TextListGetInput,type TextListInput} from './text-list-input';
import {t,languageChangeEvent} from './i18n';
import {createTextListView,type TextListViewState,type TextListSnapshot} from './text-list-view';
import {MAX_MANIFEST_BYTES} from './data-limits';

type Hooks={
  node:(id:string)=>SVGGElement|undefined;
  objects:()=>DeskObject[];
  ready:()=>boolean;
  focus:(id:string)=>Promise<unknown>|undefined;
  cancelFocus:()=>void;
  controls:{generation:()=>number;exit:()=>void;activate:(id:string,host:HTMLElement,range?:Range)=>void};
  report:(message:string,error?:boolean)=>void;
};
type ListState=TextListViewState & {
  listNumber:number;query:string|null;createdRevision:number|null;searchRun:number;
};
const newList=(listNumber:number):ListState=>({listNumber,mode:'search',draftQuery:'',query:null,title:null,
  listId:null,createdRevision:null,items:[],truncated:false,active:-1,searchRun:0,searching:false});

export function createTextListPanel(panel:HTMLElement,desk:Desk,hooks:Hooks){
  const view=createTextListView(panel,switchList,true);
  view.section.addEventListener('keydown',event=>event.stopPropagation());
  const {input,form,clear,rows}=view;
  let generation=desk.documentGeneration,lastRevision=-1,activeIndex=0,navigationRun=0;
  let navigationOwner:ListState|undefined,textOwner:{list:ListState;generation:number;startNode:Node;startOffset:number;endNode:Node;endOffset:number}|undefined;
  let lists=Array.from({length:TEXT_LIST_COUNT},(_,i)=>newList(i+1));
  let tokens=new Map<string,{source:string;text:string;kind:TextListKind;token:string}>();
  const states=new WeakMap<Desk,{generation:string;activeIndex:number;lists:ListState[];tokens:typeof tokens}>();
  let needsPaint=false;
  const current=()=>lists[activeIndex];
  const stamp=()=>({sessionId:desk.sessionId,revision:desk.revision});
  function cancelNavigation(owner?:ListState){
    if(owner&&navigationOwner!==owner)return;
    navigationRun++;
    if(navigationOwner){navigationOwner=undefined;hooks.cancelFocus();}
  }
  function ownText(list:ListState,range:Range){
    textOwner={list,generation:hooks.controls.generation(),
      startNode:range.startContainer,startOffset:range.startOffset,endNode:range.endContainer,endOffset:range.endOffset};
  }
  function selectionListId(){
    if(!textOwner)return;
    const selection=getSelection(),range=selection?.rangeCount===1?selection.getRangeAt(0):undefined;
    // In-mode Ctrl+A, dragging or native keyboard selection can change the range
    // without entering a new selection mode. Only clear the original row range.
    if(textOwner.generation===hooks.controls.generation()&&range&&
      range.startContainer===textOwner.startNode&&range.startOffset===textOwner.startOffset&&
      range.endContainer===textOwner.endNode&&range.endOffset===textOwner.endOffset)return textOwner.list.listId??undefined;
  }
  function clearOwnedText(list?:ListState){
    if(!textOwner||list&&textOwner.list!==list)return;
    if(selectionListId())hooks.controls.exit();
    textOwner=undefined;
  }
  function invalidate(list:ListState){
    list.searchRun++;list.searching=false;cancelNavigation(list);
    clearOwnedText(list);
  }
  function clearList(list:ListState){
    invalidate(list);
    Object.assign(list,newList(list.listNumber),{searchRun:list.searchRun});
    if(list===current())paint();
  }
  function refresh(){
    if(needsPaint){needsPaint=false;paint();return;}
    if(generation!==desk.documentGeneration){
      generation=desk.documentGeneration;tokens.clear();lastRevision=-1;cancelNavigation();
      clearOwnedText();
      lists.forEach(list=>Object.assign(list,newList(list.listNumber),{searchRun:list.searchRun+1}));
      activeIndex=0;paint();return;
    }
    if(lastRevision===desk.revision)return;
    lastRevision=desk.revision;
    const existing=new Set(hooks.objects().map(o=>o.id));
    view.refreshRows(current(),existing);
  }
  function readOne(id:string,issueToken=true){
    const object=desk.get(id);
    if(!['text','mermaid','wireloom'].includes(object.type))throw Error('Text lists support Markdown, Mermaid and Wireloom cards only');
    const kind=object.type as TextListKind;
    const host=kind==='text'?hooks.node(id)?.querySelector<HTMLElement>('.markdown-text'):undefined;
    if(kind==='text'&&!host?.isConnected)throw Error('Card text is not rendered');
    const map=host?textPositionMap(host):undefined;
    const source=kind==='text'?object.text:kind==='mermaid'?object.mermaidSource!:object.wireloomSource!;
    const text=map?.text??source;
    let token:string|undefined;
    if(issueToken){
      let entry=tokens.get(id);
      if(!entry||entry.source!==source||entry.text!==text||entry.kind!==kind)entry={source,text,kind,token:randomUuid()};
      tokens.delete(id);tokens.set(id,entry);token=entry.token;
      while(tokens.size>400)tokens.delete(tokens.keys().next().value!);
    }
    return{id,kind,text,host,map,contentToken:token};
  }
  // List snapshots never retain per-character DOM points or grapheme boundary sets.
  function readSnapshot(id:string,issueToken=true){
    const {kind,text,contentToken}=readOne(id,issueToken);
    return{id,kind,text,contentToken};
  }
  function updateStatus(){view.updateStatus(current(),activeIndex);}
  function paint(){
    input.value=current().draftQuery;
    view.paintRows(current(),choose);
    lastRevision=-1;refresh();updateStatus();
  }
  function switchList(index:number){
    refresh();if(index===activeIndex)return;
    cancelNavigation();hooks.controls.exit();textOwner=undefined;
    activeIndex=index;paint();
  }
  async function choose(i:number){
    refresh();const list=current(),item=list.items[i];if(!item||rows[i].disabled||!hooks.ready())return;
    cancelNavigation();const run=navigationRun,documentGeneration=generation;
    hooks.controls.exit();textOwner=undefined;list.active=i;rows.forEach((row,index)=>row.setAttribute('aria-current',String(index===i)));
    navigationOwner=list;
    try{
      await hooks.focus(item.id);
      if(run!==navigationRun||documentGeneration!==desk.documentGeneration||list!==current()||!hooks.ready())return;
      if(item.kind!=='text')return;
      const doc=readOne(item.id,false);
      if(doc.kind!=='text'||doc.text.slice(item.start,item.end)!==item.original||item.end>doc.text.length)return;
      let range:Range;try{range=doc.map!.range(item.start,item.end);}catch{return;}
      hooks.controls.activate(item.id,doc.host!,range);ownText(list,range);
    }catch(error){
      if(run===navigationRun&&!(error instanceof Error&&error.message.startsWith('Camera animation cancelled:')))hooks.report(t('controls:search.focusFailed'),true);
    }finally{if(run===navigationRun)navigationOwner=undefined;}
  }
  async function search(){
    refresh();if(!hooks.ready())return;
    const list=current(),query=input.value,createdRevision=desk.revision;
    list.draftQuery=query;invalidate(list);const run=list.searchRun,documentGeneration=generation;
    if(!query){clearList(list);return;}
    const ids=hooks.objects().slice().reverse().filter(o=>['text','mermaid','wireloom'].includes(o.type)).map(o=>o.id);
    list.searching=true;updateStatus();
    const found:TextListItem[]=[];let over=false,lastYield=performance.now();
    try{
      for(const id of ids){
        if(run!==list.searchRun||documentGeneration!==desk.documentGeneration)return;
        let doc:ReturnType<typeof readOne>;try{doc=readOne(id,false);}catch{continue;}
        const result=searchTextDocuments([doc],query,TEXT_LIST_LIMIT-found.length);
        found.push(...result.items);if(result.truncated){over=true;break;}
        if(performance.now()-lastYield>8){await new Promise<void>(resolve=>setTimeout(resolve,0));lastYield=performance.now();}
      }
      if(run!==list.searchRun||documentGeneration!==desk.documentGeneration)return;
      cancelNavigation(list);clearOwnedText(list);
      Object.assign(list,{items:found,truncated:over,active:-1,mode:'search',query,title:null,
        listId:randomUuid(),createdRevision,searching:false});
      if(list===current())paint();
    }finally{if(run===list.searchRun){list.searching=false;if(list===current())updateStatus();}}
  }
  input.oninput=()=>{current().draftQuery=input.value;};
  form.onsubmit=event=>{event.preventDefault();void search();};
  clear.onclick=()=>{refresh();clearList(current());input.focus();};
  document.addEventListener(languageChangeEvent,()=>paint());
  refresh();paint();
  return{
    uiSnapshot():TextListSnapshot{return {active:activeIndex,lists:lists.map(list=>({listId:list.listId,mode:list.mode,draftQuery:list.draftQuery,title:list.title,items:list.items,active:list.active,searching:list.searching,truncated:list.truncated})),existing:hooks.objects().map(o=>o.id)};},
    async uiAction(action:{action:string;number?:number;query?:string;listNumber?:number;listId?:string|null}){if(action.action!=='tab'&&action.listNumber!==undefined&&(action.listNumber!==activeIndex+1||action.listId!==current().listId))throw Error('The search list changed; no change was made.');if(action.action==='draft'){current().draftQuery=action.query??'';input.value=current().draftQuery;}else if(action.action==='tab'){if(action.number!==undefined&&action.number>=1&&action.number<=TEXT_LIST_COUNT)switchList(action.number-1);}else if(action.action==='search'){input.value=action.query??'';await search();}else if(action.action==='choose'){if(action.number!==undefined)await choose(action.number-1);}else if(action.action==='clear')clearList(current());},
    isBusy:()=>lists.some(list=>list.searching),
    bindDesk(next:Desk){
      cancelNavigation();clearOwnedText();
      states.set(desk,{generation,activeIndex,lists,tokens});desk=next;
      const state=states.get(next);generation=state?.generation??next.documentGeneration;activeIndex=state?.activeIndex??0;
      lists=state?.lists??Array.from({length:TEXT_LIST_COUNT},(_,i)=>newList(i+1));tokens=state?.tokens??new Map();
      rows.length=0;lastRevision=-1;needsPaint=true;
    },
    // Keep only the list ID across tab switches. DOM points belong to the newly rendered card.
    selectionListId,
    restoreSelectionOwner(listId:string,id:string,range:Range){
      const list=current();
      if(list.listId===listId&&list.items[list.active]?.id===id)ownText(list,range);
    },
    refresh,
    read(ids:string[]){
      refresh();const documents=ids.map(id=>{const doc=readOne(id);return{id:doc.id,kind:doc.kind,text:doc.text,length:doc.text.length,
        contentToken:doc.contentToken,offsetUnit:'utf16',endExclusive:true,atoms:doc.map?.atoms??[]};});
      const result={...stamp(),documents};
      if(new TextEncoder().encode(JSON.stringify(result)).byteLength>MAX_MANIFEST_BYTES-100000)throw Error('Text list response is too large; read fewer cards');
      return result;
    },
    get(raw:TextListGetInput={}){
      refresh();const {listNumber}=textListGetSchema.parse(raw);
      const docs=new Map<string,ReturnType<typeof readSnapshot>|null>();
      const existing=new Set(hooks.objects().map(o=>o.id));
      const snapshot=(list:ListState)=>({listNumber:list.listNumber,listId:list.listId,createdRevision:list.createdRevision,
        mode:list.mode,query:list.query,title:list.title,count:list.items.length,cardCount:new Set(list.items.map(item=>item.id)).size,
        truncated:list.truncated,selectedNumber:list.active<0?null:list.active+1,searching:list.searching,
        items:list.items.map((item,i)=>{
          let status:'valid'|'changed'|'deleted'='deleted';
          if(existing.has(item.id)){
            if(!docs.has(item.id)){let doc:ReturnType<typeof readSnapshot>|null;try{doc=readSnapshot(item.id,false);}catch{doc=null;}docs.set(item.id,doc);}
            const doc=docs.get(item.id);status=doc&&doc.kind===item.kind&&item.end<=doc.text.length&&doc.text.slice(item.start,item.end)===item.original?'valid':'changed';
          }
          return{number:i+1,id:item.id,kind:item.kind,start:item.start,end:item.end,snippet:{...item.snippet},status};
        })});
      return{...stamp(),activeListNumber:activeIndex+1,offsetUnit:'utf16',endExclusive:true,
        lists:(listNumber===undefined?lists:[lists[listNumber-1]]).map(snapshot)};
    },
    set(raw:TextListInput){
      refresh();if(!hooks.ready())throw Error(t('controls:search.busy'));
      const value=textListSetSchema.parse(raw),list=lists[value.listNumber-1];
      if(value.action==='clear'){clearList(list);return{...stamp(),listNumber:list.listNumber,count:0,listId:null,createdRevision:null};}
      // Validate the whole replacement before touching any list or the active tab.
      const docs=new Map<string,ReturnType<typeof readSnapshot>>();
      const next=value.items!.map(item=>{
        let doc=docs.get(item.id);if(!doc){doc=readSnapshot(item.id);docs.set(item.id,doc);}
        if(doc.contentToken!==item.contentToken)throw Error('Text changed or document replaced; read text list documents again');
        return listItem(doc,item.start,item.end);
      });
      cancelNavigation();hooks.controls.exit();textOwner=undefined;
      invalidate(list);Object.assign(list,{items:next,active:-1,truncated:false,mode:'custom',query:null,title:value.title!,
        listId:randomUuid(),createdRevision:desk.revision});
      activeIndex=value.listNumber-1;paint();
      return{...stamp(),listNumber:list.listNumber,count:list.items.length,listId:list.listId,createdRevision:list.createdRevision};
    },
  };
}
