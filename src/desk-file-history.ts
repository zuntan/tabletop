import type {UiStorage,RecentChange} from './ui-storage';
export type DeskHistoryEntry={path:string;name:string;usedAt:string};
export const historyKey='tabletop.files.recent.v1';
export class DeskFileHistory{
  private entries:DeskHistoryEntry[]=[];
  private sessionOnly=false;
  constructor(private storage:UiStorage|null){this.refresh();}
  private refresh(){
    if(!this.storage||this.sessionOnly)return;
    try{const value=JSON.parse(this.storage.getItem(historyKey)??'[]');if(Array.isArray(value))this.entries=value.filter(e=>e&&typeof e.path==='string'&&e.path.length<=4096&&typeof e.name==='string'&&typeof e.usedAt==='string').slice(0,30);}catch{/* Keep the session fallback when storage cannot be read. */}
  }
  list(){this.refresh();return structuredClone(this.entries);}
  private persist(change:RecentChange){try{if(this.storage?.recentChange)return this.storage.recentChange(change,this.entries);this.storage?.setItem(historyKey,JSON.stringify(this.entries));}catch{this.sessionOnly=true;}}
  record(path:string,name:string){this.refresh();this.entries=[{path,name,usedAt:new Date().toISOString()},...this.entries.filter(e=>e.path!==path)].slice(0,30);this.persist({action:'record',entry:this.entries[0]});}
  clear(){this.entries=[];this.persist({action:'clear'});}
  remove(path:string){this.refresh();this.entries=this.entries.filter(e=>e.path!==path);this.persist({action:'remove',path});}
}
