/** Controls still read synchronously. The desktop host supplies its own session snapshot. */
import {desktopMode} from './runtime-mode';
import type {DeskHistoryEntry} from './desk-file-history';

export type RecentChange={action:'record';entry:DeskHistoryEntry}|{action:'remove';path:string}|{action:'clear'};
export type UiStorage=Pick<Storage,'getItem'|'setItem'> & {recentChange?:(change:RecentChange,entries:DeskHistoryEntry[])=>void};
let desktop:UiStorage|undefined;
export function installUiStorage(storage:UiStorage){desktop=storage;}
export function uiStorage():UiStorage{
  if(!desktopMode)return localStorage;
  if(!desktop)throw Error('Desktop preferences are still loading');
  return desktop;
}
