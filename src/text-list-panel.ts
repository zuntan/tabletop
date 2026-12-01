import type {Desk,DeskObject} from './model';
import {textPositionMap} from './text-position-map';
import {randomUuid} from './portable-crypto';
import {listItem,searchTextDocuments,type TextListItem,type TextListKind} from './text-list';
import {TEXT_LIST_LIMIT,textListSetSchema,type TextListInput} from './text-list-input';
import {t,languageChangeEvent} from './i18n';
import {uiText,uiAttribute} from './i18n/dom';
import {MAX_MANIFEST_BYTES} from './data-limits';
import './text-list.css';

type Hooks={
  node:(id:string)=>SVGGElement|undefined;
  objects:()=>DeskObject[];
  ready:()=>boolean;
  show:()=>void;
  focus:(id:string)=>Promise<unknown>|undefined;
  cancelFocus:()=>void;
  controls:{exit:()=>void;activate:(id:string,host:HTMLElement,range?:Range)=>void};
  report:(message:string,error?:boolean)=>void;
};
export function createTextListPanel(panel:HTMLElement,desk:Desk,hooks:Hooks){
  const section=panel.querySelector('section')??document.createElement('section');
  section.id='text-list-controls';if(!section.parentElement)panel.append(section);
  const heading=uiText(document.createElement('h2'),'controls:search.title');
  const form=document.createElement('form');form.className='text-list-search';form.id='text-list-search';
  const input=document.createElement('input');input.type='search';input.id='text-list-query';input.maxLength=1000;
  uiAttribute(input,'aria-label','controls:search.query');uiAttribute(input,'placeholder','controls:search.query');
  const submit=uiText(document.createElement('button'),'controls:search.submit');submit.type='submit';
  form.append(input,submit);
  const customHeading=document.createElement('h3');customHeading.id='text-list-heading';customHeading.hidden=true;
  const toolbar=document.createElement('div');toolbar.className='text-list-toolbar';
  const count=document.createElement('span');count.id='text-list-count';count.setAttribute('role','status');
  const clear=uiText(document.createElement('button'),'controls:search.clear');clear.type='button';clear.id='text-list-clear';
  toolbar.append(count,clear);
  const notice=document.createElement('p');notice.id='text-list-notice';notice.setAttribute('role','status');
  const results=document.createElement('div');results.className='text-list-results';results.id='text-list-results';
  section.append(heading,form,customHeading,toolbar,notice,results);
  section.addEventListener('keydown',event=>event.stopPropagation());

  let generation=desk.documentGeneration,lastRevision=-1,mode:'search'|'custom'='search',searched=false;
  let items:TextListItem[]=[],truncated=false,active=-1,searchRun=0,navigationRun=0,navigating=false,searching=false;
  const tokens=new Map<string,{source:string;text:string;kind:TextListKind;token:string}>();
  const rows:HTMLButtonElement[]=[];
  const stamp=()=>({sessionId:desk.sessionId,revision:desk.revision});
  const cancelNavigation=()=>{navigationRun++;if(navigating){navigating=false;hooks.cancelFocus();}};
  function clearList(){
    searchRun++;cancelNavigation();hooks.controls.exit();
    items=[];active=-1;truncated=false;mode='search';searched=false;searching=false;input.value='';customHeading.textContent='';
    paint();
  }
  function refresh(){
    if(generation!==desk.documentGeneration){generation=desk.documentGeneration;tokens.clear();lastRevision=-1;clearList();}
    if(lastRevision===desk.revision)return;
    lastRevision=desk.revision;
    const existing=new Set(hooks.objects().map(o=>o.id));
    rows.forEach((row,i)=>{
      const deleted=!existing.has(items[i].id);row.disabled=deleted;
      row.querySelector('.text-list-kind')!.textContent=deleted?t('controls:search.deleted'):kindName(items[i].kind);
    });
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
  const kindName=(kind:TextListKind)=>kind==='text'?t('controls:search.body'):kind==='mermaid'?'Mermaid':'Wireloom';
  function updateStatus(){
    form.hidden=mode==='custom';customHeading.hidden=mode!=='custom';
    count.textContent=t('controls:search.results',{count:items.length})+' · '+t('controls:search.cards',{count:new Set(items.map(item=>item.id)).size});
    notice.textContent=searching?t('controls:search.searching'):truncated?t('controls:search.truncated'):
      !items.length?t(searched||mode==='custom'?'controls:search.empty':'controls:search.hint'):'';
    notice.hidden=!notice.textContent;
    submit.disabled=searching;
  }
  function paint(){
    results.replaceChildren();rows.length=0;
    items.forEach((item,i)=>{
      const row=document.createElement('button');row.type='button';row.className='text-list-row';row.dataset.kind=item.kind;
      row.dataset.cardId=item.id;row.setAttribute('aria-current',String(i===active));
      const meta=document.createElement('span');meta.className='text-list-meta';
      const id=document.createElement('span');id.className='text-list-id';id.textContent=item.id;id.title=item.id;
      const kind=document.createElement('span');kind.className='text-list-kind';kind.textContent=kindName(item.kind);meta.append(id,kind);
      const snippet=document.createElement('span');snippet.className='text-list-snippet';
      const mark=document.createElement('mark');mark.textContent=item.snippet.match;
      snippet.append((item.snippet.leading?'…':'')+item.snippet.before,mark,item.snippet.after+(item.snippet.trailing?'…':''));
      row.append(meta,snippet);row.onclick=()=>{void choose(i);};results.append(row);rows.push(row);
    });
    lastRevision=-1;refresh();updateStatus();
  }
  async function choose(i:number){
    refresh();const item=items[i];if(!item||rows[i].disabled||!hooks.ready())return;
    cancelNavigation();const run=navigationRun,documentGeneration=generation;
    hooks.controls.exit();active=i;rows.forEach((row,index)=>row.setAttribute('aria-current',String(index===i)));
    navigating=true;
    try{
      await hooks.focus(item.id);
      if(run!==navigationRun||documentGeneration!==desk.documentGeneration||!hooks.ready())return;
      if(item.kind!=='text')return;
      const current=readOne(item.id,false);
      if(current.kind!=='text'||current.text.slice(item.start,item.end)!==item.original||item.end>current.text.length)return;
      let range:Range;
      try{range=current.map!.range(item.start,item.end);}catch{return;}
      hooks.controls.activate(item.id,current.host!,range);
    }catch(error){
      if(run===navigationRun&&!(error instanceof Error&&error.message.startsWith('Camera animation cancelled:')))hooks.report(t('controls:search.focusFailed'),true);
    }finally{if(run===navigationRun)navigating=false;}
  }
  async function search(){
    refresh();if(!hooks.ready())return;
    const query=input.value;
    searchRun++;cancelNavigation();const run=searchRun,documentGeneration=generation;
    const ids=hooks.objects().slice().reverse().filter(o=>['text','mermaid','wireloom'].includes(o.type)).map(o=>o.id);
    searching=true;updateStatus();
    const found:TextListItem[]=[];let over=false,lastYield=performance.now();
    try{
      if(query)for(const id of ids){
        if(run!==searchRun||documentGeneration!==desk.documentGeneration)return;
        let doc:ReturnType<typeof readOne>;
        try{doc=readOne(id,false);}catch{continue;}
        const result=searchTextDocuments([doc],query,TEXT_LIST_LIMIT-found.length);
        found.push(...result.items);if(result.truncated){over=true;break;}
        if(performance.now()-lastYield>8){await new Promise<void>(resolve=>setTimeout(resolve,0));lastYield=performance.now();}
      }
      if(run!==searchRun||documentGeneration!==desk.documentGeneration)return;
      items=found;truncated=over;active=-1;mode='search';searched=!!query;searching=false;paint();
    }finally{if(run===searchRun){searching=false;updateStatus();}}
  }
  form.onsubmit=event=>{event.preventDefault();void search();};
  clear.onclick=()=>{clearList();input.focus();};
  document.addEventListener(languageChangeEvent,()=>{paint();});
  refresh();updateStatus();
  return{
    refresh,
    read(ids:string[]){
      refresh();const documents=ids.map(id=>{const doc=readOne(id);return{id:doc.id,kind:doc.kind,text:doc.text,length:doc.text.length,
        contentToken:doc.contentToken,offsetUnit:'utf16',endExclusive:true,atoms:doc.map?.atoms??[]};});
      const result={...stamp(),documents};
      if(new TextEncoder().encode(JSON.stringify(result)).byteLength>MAX_MANIFEST_BYTES-100000)throw Error('Text list response is too large; read fewer cards');
      return result;
    },
    set(raw:TextListInput){
      refresh();if(!hooks.ready())throw Error(t('controls:search.busy'));
      const value=textListSetSchema.parse(raw);
      if(value.action==='clear'){clearList();return{...stamp(),count:0};}
      // Validate every range before changing the displayed list or opening it.
      const next=value.items!.map(item=>{
        const doc=readOne(item.id);
        if(doc.contentToken!==item.contentToken)throw Error('Text changed or document replaced; read text list documents again');
        return listItem(doc,item.start,item.end);
      });
      searchRun++;cancelNavigation();searching=false;items=next;active=-1;truncated=false;mode='custom';searched=false;
      customHeading.textContent=value.title!;paint();hooks.show();
      return{...stamp(),count:items.length};
    },
  };
}
