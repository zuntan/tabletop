import {t} from './i18n';
import {uiText,uiAttribute} from './i18n/dom';
import type {TextListItem,TextListKind} from './text-list';
import {TEXT_LIST_COUNT} from './text-list-input';
import './text-list.css';

export type TextListViewState={
  listId:string|null;mode:'search'|'custom';draftQuery:string;title:string|null;
  items:TextListItem[];active:number;searching:boolean;truncated:boolean;
};
export type TextListSnapshot={active:number;lists:TextListViewState[];existing:string[]};

// The document owner and the floating view share presentation, never navigation or edit state.
export function createTextListView(panel:HTMLElement,switchList:(index:number)=>void,showHeading:boolean){
  const section=panel.querySelector('section')??document.createElement('section');
  section.id='text-list-controls';if(!section.parentElement)panel.append(section);
  if(showHeading)section.append(uiText(document.createElement('h2'),'controls:search.title'));
  const tabs=document.createElement('div');tabs.id='text-list-tabs';tabs.setAttribute('role','tablist');
  uiAttribute(tabs,'aria-label','controls:search.lists');
  const body=document.createElement('div');body.id='text-list-body';body.setAttribute('role','tabpanel');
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
  body.append(form,customHeading,toolbar,notice,results);section.append(tabs,body);

  const rows:HTMLButtonElement[]=[],tabButtons:HTMLButtonElement[]=[];
  let activeIndex=0;
  for(let i=0;i<TEXT_LIST_COUNT;i++){
    const tab=document.createElement('button');tab.type='button';tab.id=`text-list-tab-${i+1}`;
    tab.setAttribute('role','tab');tab.setAttribute('aria-controls',body.id);tab.dataset.listNumber=String(i+1);
    tab.onclick=()=>switchList(i);
    tab.onkeydown=event=>{
      let index:number;
      if(event.key==='ArrowRight')index=(activeIndex+1)%TEXT_LIST_COUNT;
      else if(event.key==='ArrowLeft')index=(activeIndex+TEXT_LIST_COUNT-1)%TEXT_LIST_COUNT;
      else if(event.key==='Home')index=0;else if(event.key==='End')index=TEXT_LIST_COUNT-1;else return;
      event.preventDefault();switchList(index);tabButtons[index].focus();
    };
    tabs.append(tab);tabButtons.push(tab);
  }
  function updateStatus(list:TextListViewState,index:number){
    activeIndex=index;
    tabButtons.forEach((tab,i)=>{tab.textContent=t('controls:search.tab',{number:i+1});tab.setAttribute('aria-selected',String(i===activeIndex));tab.tabIndex=i===activeIndex?0:-1;});
    body.setAttribute('aria-labelledby',tabButtons[activeIndex].id);
    form.hidden=list.mode==='custom';customHeading.hidden=list.mode!=='custom';customHeading.textContent=list.title??'';
    count.textContent=t('controls:search.results',{count:list.items.length})+' · '+t('controls:search.cards',{count:new Set(list.items.map(item=>item.id)).size});
    notice.textContent=list.searching?t('controls:search.searching'):list.truncated?t('controls:search.truncated'):
      !list.items.length?t(list.listId!==null?'controls:search.empty':'controls:search.hint'):'';
    notice.hidden=!notice.textContent;submit.disabled=list.searching;
  }
  const kindName=(kind:TextListKind)=>kind==='text'?t('controls:search.body'):kind==='mermaid'?'Mermaid':'Wireloom';
  function paintRows(list:TextListViewState,choose:(index:number)=>void){
    results.replaceChildren();rows.length=0;
    list.items.forEach((item,i)=>{
      const row=document.createElement('button');row.type='button';row.className='text-list-row';row.dataset.kind=item.kind;
      row.dataset.cardId=item.id;row.dataset.number=String(i+1);row.setAttribute('aria-current',String(i===list.active));
      const meta=document.createElement('span');meta.className='text-list-meta';
      const number=document.createElement('span');number.className='text-list-number';number.textContent=`${i+1}.`;
      const id=document.createElement('span');id.className='text-list-id';id.textContent=item.id;id.title=item.id;
      const kind=document.createElement('span');kind.className='text-list-kind';meta.append(number,id,kind);
      const snippet=document.createElement('span');snippet.className='text-list-snippet';
      const mark=document.createElement('mark');mark.textContent=item.snippet.match;
      snippet.append((item.snippet.leading?'…':'')+item.snippet.before,mark,item.snippet.after+(item.snippet.trailing?'…':''));
      row.append(meta,snippet);row.onclick=()=>{void choose(i);};results.append(row);rows.push(row);
    });
  }
  function refreshRows(list:TextListViewState,existing:Set<string>){
    rows.forEach((row,i)=>{
      const item=list.items[i];if(!item)return;
      const deleted=!existing.has(item.id);row.disabled=deleted;
      row.querySelector('.text-list-kind')!.textContent=deleted?t('controls:search.deleted'):kindName(item.kind);
    });
  }
  return {section,input,form,clear,rows,paintRows,refreshRows,updateStatus};
}
