import{test}from'node:test';import assert from'node:assert/strict';import{installDesktopTextInput}from'../src/desktop-text-input';
test('delayed native paste never crosses desk or focus generations',async()=>{
 class Input{type='text';disabled=false;readOnly=false;value='';selectionStart=0;selectionEnd=0;}
 class Textarea extends Input{}
 class Doc extends EventTarget{activeElement=new Input();defaultView=new EventTarget();writes:string[]=[];execCommand(name:string,_ui?:boolean,text?:string){if(name==='insertText')this.writes.push(text!);return true;}}
 const names=['HTMLInputElement','HTMLTextAreaElement','navigator'] as const,old=names.map(n=>Object.getOwnPropertyDescriptor(globalThis,n));
 let resolve:(s:string)=>void=()=>{};const pending:((s:string)=>void)[]=[];
 Object.defineProperty(globalThis,'HTMLInputElement',{configurable:true,value:Input});Object.defineProperty(globalThis,'HTMLTextAreaElement',{configurable:true,value:Textarea});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{readText:()=>new Promise<string>(r=>{resolve=r;pending.push(r);})}}});
 const doc=new Doc();let context='desk-a:0';const dispose=installDesktopTextInput(doc as unknown as Document,error=>{throw error;},()=>context);
 const paste=()=>{const event=new Event('paste',{cancelable:true});Object.defineProperty(event,'target',{value:doc.activeElement});doc.dispatchEvent(event);};
 try{
  paste();context='desk-b:1';resolve('must not enter B');await Promise.resolve();assert.deepEqual(doc.writes,[]);
  paste();doc.dispatchEvent(new Event('focusout'));resolve('must not enter after refocus');await Promise.resolve();assert.deepEqual(doc.writes,[]);
  paste();paste();pending.at(-2)!('older');pending.at(-1)!('newer');await Promise.resolve();assert.deepEqual(doc.writes,['newer']);
  paste();dispose();resolve('after cleanup');await Promise.resolve();assert.deepEqual(doc.writes,['newer']);
 }finally{dispose();names.forEach((n,i)=>{if(old[i])Object.defineProperty(globalThis,n,old[i]!);else delete(globalThis as any)[n];});}
});
