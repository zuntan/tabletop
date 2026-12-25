import {Desk} from './model';
import {PartClipboard} from './part-clipboard';
import type {Camera} from './camera-control';
import type {TextSelectionSnapshot} from './text-selection';
import type {PinVisibility} from './pin-series';
import type {SceneBitmaps} from './scene-bitmaps';

/** Owns live documents. Switching never serializes/replaces a document or its Undo stack. */
export class DeskSession {
  readonly camera:Camera={x:60,y:50,zoom:1};
  readonly clipboard=new PartClipboard();
  pinVisibility:PinVisibility='all';
  textSelection:TextSelectionSnapshot|undefined;
  textSelectionListId?:string;
  bitmaps?:SceneBitmaps;
  constructor(readonly desk:Desk){}
}
export class DeskSessions {
  private readonly entries=new Map<string,DeskSession>();
  active:DeskSession;
  constructor(first:Desk){this.active=this.add(first);}
  add(desk:Desk){
    if(this.entries.has(desk.sessionId))throw Error('Desk session is already open');
    const session=new DeskSession(desk);this.entries.set(desk.sessionId,session);return session;
  }
  all(){return [...this.entries.values()];}
  /** Human paste in this window only. Agent reads remain scoped to their assigned session. */
  copiedParts(token:string){
    for(const session of this.entries.values()){
      const data=session.clipboard.export(token);
      if(data)return data;
    }
    return null;
  }
  get(id:string){const value=this.entries.get(id);if(!value)throw Error('Desk session is not open');return value;}
  activate(id:string){this.active=this.get(id);return this.active;}
  remove(id:string){
    const session=this.get(id);if(session===this.active)throw Error('Activate a different desk before closing this session');
    session.bitmaps?.retain([]);
    this.entries.delete(id);
  }
}
