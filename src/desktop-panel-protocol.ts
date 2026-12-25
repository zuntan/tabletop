import type {ObjectFilter} from './object-filter';
import type {FormatMemory} from './format-style';
import type {StampMemory} from './stamp-controls';
import type {StickerMemory,StickerAction} from './sticker-controls';
import type {DeskObject,Operation} from './model';
import type {Settings} from './settings';
import type {DesktopPanel,DockEdge} from './desktop-docks';
import type {AlignAction} from './alignment';
export type PanelStamp={session:string;epoch:number;generation:string;revision:number;selection:string};
export type PanelAction=
 |{kind:'operations';operations:Operation[];selectId?:string;resets?:{id:string;keys:string[]}[]}
 |{kind:'format';index:number;capture:boolean}
 |{kind:'stamp';designId:string;dated:boolean}
 |{kind:'stampDate';dated:boolean}
 |{kind:'sticker';action:StickerAction}
 |{kind:'seriesChoice';id:string}
 |{kind:'cutoutCopy'}
 |{kind:'create';type:DeskObject['type'];extra?:Partial<DeskObject>}
 |{kind:'deskLink';path?:string}
 |{kind:'tool';name:string}
 |{kind:'align';action:AlignAction|'fit'|'reset'}
 |{kind:'search';action:'search'|'tab'|'clear'|'choose'|'draft';number?:number;query?:string;listNumber?:number;listId?:string|null}
 |{kind:'inspectorFilter';filter:ObjectFilter}
 |{kind:'inspectorTab';tab:'properties'|'objects'|'history'}
 |{kind:'select';id:string;add?:boolean}
 |{kind:'editing';value:boolean}
 |{kind:'view';tab:string}
 |{kind:'dock';edge:DockEdge}
 |{kind:'group';target:DesktopPanel}
 |{kind:'detach'}
 |{kind:'hide'}
 |{kind:'dockGroup'}
 |{kind:'files';startIndex:number;files:{name:string;type:string;data:string}[]};
export type PanelPacket={activeTab?:string;members?:DesktopPanel[];groups?:DesktopPanel[][];serial:number;edge:DockEdge;panel:DesktopPanel;instance:string;stamp:PanelStamp;language:'ja'|'en';theme:string;
 scene:DeskObject[];selected:string[];settings:Settings;series:ReturnType<import('./model').Desk['listSettings']>;
 formatMemory:FormatMemory;stampMemory:StampMemory;stickerMemory:StickerMemory;chosenSeries:string;seriesOpen:boolean;filter:ObjectFilter;inspectorPresentation:{fitVisible:boolean;fitDisabled:boolean;propertiesEmpty:boolean;url:string|null};inspectorTab:'properties'|'objects'|'history';point:{x:number;y:number};history:{text:string;title:string}[];search:import('./text-list-view').TextListSnapshot|null|undefined;reference?:string;ready:boolean;grid:boolean;pinVisibility:import('./pin-series').PinVisibility;pointed:boolean};
export type PanelRequest={panel:DesktopPanel;instance:string;id:string;deadline:number;stamp:PanelStamp;action:PanelAction};
export function samePanelStamp(a:PanelStamp,b:PanelStamp){return a.session===b.session&&a.epoch===b.epoch&&a.generation===b.generation&&a.revision===b.revision&&a.selection===b.selection;}
