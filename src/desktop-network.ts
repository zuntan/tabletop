import {native} from './desktop-host';
import {tr} from './desktop-menu';
import {preferences} from './desktop-preferences';
import {createIcon} from './icons';
import {languageChangeEvent} from './i18n';

export type Certificate={fingerprint:string;expiresAt:number;valid:boolean};
export type Binding={address:string;port:number;endpoints:string[];certificate:Certificate|null;lan:boolean};
export type Network={active:Binding|null;addresses:string[];certificate?:Certificate;certificateError?:string};
export type Connection={address:string;port:number;tls:boolean};
export type Conflict={connection:Connection;suggested:number|null};
type ListenResult={active:Binding}|{conflict:true;suggested:number|null};
export const networkInfo=()=>native().core.invoke<Network>('agent_network');
export const certificate=(regenerate:boolean)=>native().core.invoke<Certificate>('agent_certificate',{regenerate});
export const listen=({address,port,tls}:Connection)=>native().core.invoke<ListenResult>('agent_listen',{address,port,tls});
export async function copyEndpoint(endpoint:string){
 if(!navigator.clipboard?.writeText)throw Error(tr('クリップボードを使用できません。','Clipboard unavailable.'));
 await navigator.clipboard.writeText(endpoint);
}

export async function startDesktopNetwork(conflict:(data:Conflict)=>Promise<boolean>,notify:(text:string)=>void,report:(error:unknown)=>void,start=true){
 const indicator=document.createElement('button');
 indicator.id='desktop-port';indicator.type='button';
 document.querySelector('#ai-activity-led')!.before(indicator);
 let current:Binding|null=null;
 function update(){
   const uri=current?.endpoints[0];
   indicator.disabled=!uri;
   indicator.title=uri?tr('接続文字列をコピー','Copy connection URI')+'  '+uri:tr('AI接続の待受停止中','AI listener is off');
   indicator.setAttribute('aria-label',indicator.title);
   indicator.replaceChildren();
   if(current?.certificate)indicator.append(createIcon('lock',13));
   indicator.append(current?String(current.port):'OFF');
 }
 indicator.onclick=()=>{
   const uri=current?.endpoints[0];
   if(uri)void copyEndpoint(uri).then(()=>notify(tr('接続文字列をコピーしました。','Connection URI copied.'))).catch(report);
 };
 document.addEventListener(languageChangeEvent,update);
 await native().event.listen<Binding|null>('desktop-listener-changed',event=>{current=event.payload;update();});
 update();
 if(!start)return;
 const {address,port,tls}=preferences(),connection={address,port,tls};
 const result=await listen(connection);
 if('active' in result){current=result.active;update();return;}
 if(!await conflict({connection,suggested:result.suggested}))
   report(tr('ポートは使用中です。アプリの設定からAI接続を開始できます。','Port in use. Start the listener from app settings.'));
}
