import {pagesFileRequest} from './pages-desk';
import {desktopMode,pagesMode} from './runtime-mode';
import {t} from './i18n';

/** Select I/O once at the host boundary; archive validation stays in shared code. */
export function createFileHost(options:{base:()=>string;browser:(request:unknown)=>Promise<any>}){
  return async(request:unknown):Promise<any>=>{
    if(desktopMode)throw Error(t('files:fileAccessUnavailable'));
    if(pagesMode)return pagesFileRequest(request,options.base());
    return options.browser(request);
  };
}
