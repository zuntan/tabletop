import {TEXT_LIST_LIMIT} from './text-list-input';

export type TextListKind='text'|'mermaid'|'wireloom';
export type TextListDocument={id:string;kind:TextListKind;text:string};
export type TextListItem={id:string;kind:TextListKind;start:number;end:number;original:string;
  snippet:{before:string;match:string;after:string;leading:boolean;trailing:boolean}};

export function listItem(doc:TextListDocument,start:number,end:number):TextListItem{
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>doc.text.length)throw Error('Invalid text list range');
  const splitsSurrogate=(n:number)=>n>0&&n<doc.text.length&&/[\uD800-\uDBFF]/.test(doc.text[n-1])&&/[\uDC00-\uDFFF]/.test(doc.text[n]);
  if(splitsSurrogate(start)||splitsSurrogate(end))throw Error('Range splits a Unicode code point');
  const safeStart=(n:number)=>n>0&&/[\uDC00-\uDFFF]/.test(doc.text[n]??'')?n-1:n;
  const safeEnd=(n:number)=>n<doc.text.length&&/[\uDC00-\uDFFF]/.test(doc.text[n]??'')?n+1:n;
  const from=safeStart(Math.max(0,start-24)),matchEnd=safeEnd(Math.min(end,start+80));
  const to=safeEnd(Math.min(doc.text.length,matchEnd===end?end+24:matchEnd));
  return{id:doc.id,kind:doc.kind,start,end,original:doc.text.slice(start,end),snippet:{
    before:doc.text.slice(from,start),match:doc.text.slice(start,matchEnd),after:doc.text.slice(matchEnd,to),
    leading:from>0,trailing:to<doc.text.length}};
}

/** Literal Unicode-insensitive matches retain original UTF-16 offsets and text. */
export function* textMatches(text:string,query:string){
  if(!query)return;
  const escaped=query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  for(const match of text.matchAll(new RegExp(escaped,'giu')))yield{start:match.index!,end:match.index!+match[0].length};
}
export function searchTextDocuments(docs:TextListDocument[],query:string,limit=TEXT_LIST_LIMIT){
  const items:TextListItem[]=[];
  for(const doc of docs)for(const range of textMatches(doc.text,query)){
    if(items.length===limit)return{items,truncated:true};
    items.push(listItem(doc,range.start,range.end));
  }
  return{items,truncated:false};
}
