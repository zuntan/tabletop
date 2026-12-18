import {setTimeout as delay} from 'node:timers/promises';
// The debug host builds the native menu and routes the selected path to its owner.
export async function chooseNative(js:(script:string,args?:unknown[])=>Promise<any>,selector:string,...path:number[]){
 await js("return window.__TAURI__.core.invoke('desktop_popup_probe',{path:arguments[0]}).then(()=>{document.querySelector(arguments[1]).click();return true;});",[path,selector]);
 await delay(100);
}
export const filePositions:Record<string,number>={'#load-desk':1,'#save-desk':4,'#save-desk-as':5,'#open-desk-pdf':7,'#open-desk-png':8};
