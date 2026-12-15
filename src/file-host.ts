import {pagesFileRequest} from './pages-desk';
import {desktopMode,pagesMode} from './runtime-mode';
import {createDesktopFileHost} from './desktop-files';

/** Select I/O once at the host boundary; archive validation stays in shared code. */
export function createFileHost(options:{base:()=>string;validatePath?:(path:string,sessionId:string)=>void;browser:(request:unknown)=>Promise<any>}){
  if(desktopMode)return createDesktopFileHost(options.base,options.validatePath);
  return async(request:unknown):Promise<any>=>{
    if(pagesMode)return pagesFileRequest(request,options.base());
    return options.browser(request);
  };
}
