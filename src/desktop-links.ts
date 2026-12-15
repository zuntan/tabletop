import {t} from './i18n';
import {native} from './desktop-host';
/** Keep URL navigation out of the editor WebView, including Markdown and detached properties. */
export function installDesktopLinks(report:(error:unknown)=>void){
 void native().event.listen('desktop-external-failed',()=>report(Error(t('desktop:externalLaunchFailed')))).catch(report);
 const open=(event:MouseEvent)=>{
  if(event.defaultPrevented||event.type==='click'&&event.button!==0||event.type==='auxclick'&&event.button!==1)return;
  const link=event.target instanceof Element?event.target.closest('a'):null;if(!link)return;
  const href=link.getAttribute('href')??link.getAttributeNS('http://www.w3.org/1999/xlink','href');if(!href)return;
  let url:URL;try{url=new URL(href,document.baseURI);}catch{return;}if(!['http:','https:'].includes(url.protocol))return;
  event.preventDefault();void native().core.invoke('desktop_open_url',{url:url.href}).catch(report);
 };
 document.addEventListener('click',open);document.addEventListener('auxclick',open);
}
