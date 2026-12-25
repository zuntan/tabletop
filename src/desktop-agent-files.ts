import {Desk, type Request} from './model';
import type {DeskSession,DeskSessions} from './desk-sessions';
import {native} from './desktop-host';
import {desktopTransfer} from './desktop-transfer';
import {createDesktopFileHost,rememberDesktopFile} from './desktop-files';
import {decodeDeskFile,encodeDeskFile} from './desk-file';
import {assetMime} from './asset-format';
import {bytesDataUrl,dataBytes} from './binary-envelope';

type Reference={path?:string;filename?:string};
type AssetImport={method:'asset_import';id:string;source:{svg:string}|{dataUrl:string}|{path:string};
  mode?:string;x?:number;y?:number;width?:number;height?:number;asProp?:boolean;title?:string;url?:string;
  expectedRevision?:number;actor?:string;snap?:'desk'|'exact'};
export type FileCommand =
  | {method:'import';byteLength:number}
  | {method:'export';expectedRevision?:number}
  | {method:'open';path?:string|null}
  | ({method:'save';overwrite?:boolean}&Reference)
  | ({method:'load';confirm:boolean;expectedRevision:number;expectedSessionId:string;actor?:string}&Reference)
  | {method:'asset_read';id:string;exportFile?:boolean}
  | AssetImport
  | Extract<Request,{method:'raster'}>
  | {method:'pdf';path?:string;overwrite?:boolean;expectedRevision?:number};

export interface FileHooks {
  create():Desk;
  show(desk:Desk):void;
  saved(path:string,name:string):void;
  allowed(method:string):void;
  execute(target:DeskSession,request:Request):Promise<unknown>;
}
function io(operation:unknown){return native().core.invoke<string>('desktop_file_io',{operation});}
function reference({path,filename}:Reference,pdf=false){
  if((filename===undefined)===(path===undefined))throw Error('Specify exactly one of filename or path');
  if(filename!==undefined&&(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.tabletop$/.test(filename)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(filename)))throw Error('Use a simple .tabletop filename');
  return io({action:'agentPath',path:path??filename,pdf});
}
function embedded(src:string){
  const match=/^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/.exec(src);
  if(!match||match[2].length>13_333_600)throw Error('Expected an embedded image up to 10 MB');
  const bytes=dataBytes(src);
  if(assetMime(bytes)!==match[1])throw Error('Image MIME type does not match its content');
  return bytes;
}
async function imageResult(bytes:Uint8Array,metadata:object,exportFile:boolean,check:()=>Promise<void>){
  const mimeType=assetMime(bytes),data=bytesDataUrl(bytes,mimeType).split(',')[1];
  const extension=mimeType==='image/svg+xml'?'svg':mimeType==='image/jpeg'?'jpg':mimeType.slice(6);
  await check();
  const path=exportFile?await io({action:'exportAsset',extension,data}):undefined;
  return {...metadata,mimeType,byteLength:bytes.length,path,...(extension==='svg'?{svg:new TextDecoder().decode(bytes)}:{imageBase64:data})};
}
async function importImage(op:AssetImport,desk:Desk,apply:(request:Request)=>Promise<unknown>){
  const {id,source,mode='add',x,y,width,height,title,url,asProp,snap,actor,expectedRevision}=op;
  if(mode!=='add'&&mode!=='replace')throw Error('Expected add or replace');
  const bytes='path' in source?dataBytes(await io({action:'readAsset',path:source.path})):
    'svg' in source?new TextEncoder().encode(source.svg):embedded(source.dataUrl);
  const mime=assetMime(bytes),svg=mime==='image/svg+xml',src=bytesDataUrl(bytes,mime);
  if('svg' in source&&!svg)throw Error('Expected SVG');
  if(asProp&&(!svg||url))throw Error('Props require SVG and cannot have links');
  if(mode==='replace'){
    if([x,y,width,height,title,url,asProp].some(v=>v!==undefined))throw Error('Replacement accepts only source');
    const current=desk.get(id);
    if(!['image','svg','prop'].includes(current.type)||current.type==='prop'&&!svg)throw Error('Invalid replacement target');
    return apply({method:'execute',snap,actor,expectedRevision,operations:[{kind:'update',id,patch:{src}}]});
  }
  return apply({method:'execute',snap,actor,expectedRevision,operations:[{kind:'add',object:{
    id,type:asProp?'prop':svg?'svg':'image',src,x:x??0,y:y??0,width:width??480,height:height??354,text:title??id,...(url!==undefined?{url}:{})
  }}]});
}

// Read and validate before creating a tab or replacing the live document.
// Recheck after asynchronous work, including immediately before atomic rename.
export async function runFileCommand(op:FileCommand,sessions:DeskSessions,hooks:FileHooks,check:()=>Promise<void>,lan:boolean,requestId:number,canReuseTab:()=>boolean){
  if(lan&&(op.method==='load'||op.method==='save'||op.method==='pdf'&&op.path!==undefined||
    op.method==='open'&&op.path!=null||op.method==='asset_read'&&op.exportFile||
    op.method==='asset_import'&&'path' in op.source))throw Error('Application-host files are unavailable over LAN');
  const transfer=desktopTransfer(requestId,check);
  const target=sessions.active,desk=target.desk,revision=desk.revision,sessionId=desk.sessionId,generation=desk.documentGeneration;
  const assertPath=(path:string)=>{
    if(sessions.all().some(s=>(s!==target||op.method==='open')&&s.desk.filePath===path))throw Error('File already open in another tab');
  };
  const host=createDesktopFileHost(()=>'',assertPath,check);
  const apply=async(request:Request)=>{await check();return hooks.execute(target,request);};
  switch(op.method){
    case 'import': {
      hooks.allowed('load_document');
      const bytes=await transfer.receive(op.byteLength);
      const {objects,settings,warnings}=await decodeDeskFile(bytes);
      await check();
      hooks.allowed('load_document');
      const next=hooks.create();
      next.replaceDocument({objects,settings},'agent-01',{unsaved:true});
      hooks.show(next);
      return {...next.summary(),byteLength:bytes.length,formatVersion:1,missingAssets:warnings,unsaved:true};
    }
    case 'export': {
      hooks.allowed('file_snapshot');
      if(op.expectedRevision!==undefined&&op.expectedRevision!==revision)throw Error('Revision conflict: refresh before exporting');
      const bytes=await encodeDeskFile(desk);
      await transfer.send(bytes);
      return {...desk.summary(),byteLength:bytes.length,formatVersion:1};
    }
    case 'open':
    case 'load': {
      hooks.allowed('load_document');
      if(op.method==='load'){
        if(!op.confirm||op.expectedRevision!==revision||op.expectedSessionId!==sessionId)throw Error('Confirmation or session/revision mismatch');
      }
      const path=op.method==='open'&&op.path==null?undefined:await reference({path:op.path??undefined,filename:op.method==='load'?op.filename:undefined});
      const file=path?await host({action:'load',path,sessionId}):undefined;
      const decoded=file?await decodeDeskFile(file.bytes):undefined;
      await check();
      hooks.allowed('load_document');
      if(file)assertPath(file.path);
      const extras={path:file?.path,formatVersion:1,missingAssets:decoded?.warnings??[]};
      const document=decoded&&{objects:decoded.objects,settings:decoded.settings};
      // Check ownership after all asynchronous reads. Explicit blank opens always add a tab.
      if(op.method==='open'&&(!document||!canReuseTab())){
        const next=hooks.create();
        if(document){next.replaceDocument(document,'agent-01');rememberDesktopFile(next,file.path,file.diskVersion);}
        hooks.show(next);
        return {...next.summary(),...extras};
      }
      const result=await hooks.execute(target,{method:'load_document',document,confirm:true,expectedSessionId:sessionId,expectedRevision:revision,actor:op.method==='open'?'agent-01':op.actor,filePath:file.path});
      rememberDesktopFile(desk,file.path,file.diskVersion);
      return {...result as object,...extras,filename:op.method==='load'?op.filename:undefined};
    }
    case 'save': {
      if(op.filename!==undefined&&op.overwrite)throw Error('Use path for explicit overwrite');
      hooks.allowed('file_snapshot');
      const path=await reference(op);
      await check();
      const {count,name}=desk.summary(),previousPath=desk.filePath;
      const bytes=await encodeDeskFile(desk);
      const {diskVersion,...saved}=await host({action:'save',path,overwrite:op.overwrite??false,bytes,sessionId});
      // Native commit may finish after a tab switch or edit. Keep the save
      // destination for this document, but never mark a newer revision clean.
      let updated=false;
      if(desk.documentGeneration===generation&&desk.filePath===previousPath){
        rememberDesktopFile(desk,saved.path,diskVersion);
        updated=desk.markSaved(revision);
        hooks.saved(saved.path,name);
      }
      return {...saved,sessionId,revision,count,formatVersion:1,filename:op.filename,browserSavedState:updated?'updated':'unchanged'};
    }
    case 'asset_import':return importImage(op,desk,apply);
    case 'asset_read': {
      const obj=desk.get(op.id),id=op.id;
      if(['image','svg','prop'].includes(obj.type)&&obj.src)return imageResult(embedded(obj.src),{id},!!op.exportFile,check);
      const method=obj.type==='mermaid'?'mermaid_render':obj.type==='wireloom'?'wireloom_render':'qr_render';
      const result=await apply({method,id}) as {svg:string};
      return imageResult(new TextEncoder().encode(result.svg),{id,...result},!!op.exportFile,check);
    }
    case 'raster': {
      const {dataUrl,...meta}=await apply(op) as {dataUrl:string};
      return imageResult(embedded(dataUrl),meta,!lan,check);
    }
    case 'pdf': {
      if(op.path===undefined&&op.overwrite)throw Error('Overwrite requires an application-host PDF path');
      const path=op.path===undefined?undefined:await reference({path:op.path},true);
      const {base64,...meta}=await apply({method:'pdf_export',expectedRevision:op.expectedRevision}) as {base64:string};
      const bytes=dataBytes(base64);
      if(!path){
        await transfer.send(bytes);
        return {...meta,mimeType:'application/pdf',byteLength:bytes.length};
      }
      const saved=await host({action:'save',pdf:true,path,sessionId,bytes,overwrite:op.overwrite??false});
      return {...meta,path:saved.path,bytes:saved.bytes,mimeType:'application/pdf'};
    }
  }
}
