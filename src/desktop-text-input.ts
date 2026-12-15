/** Linux WebKitGTK native-field compatibility at the desktop host boundary.
 * Use the engine's editing history; canvas and custom/contenteditable editors stay out.
 */
export function installDesktopTextInput(document:Document,report:(error:unknown)=>void,context:()=>unknown=()=>undefined){
  const composing=new WeakSet<EventTarget>();
  let generation=0;const invalidate=()=>{generation++;};
  const field=(target:EventTarget|null)=>{
    if(!(target instanceof HTMLTextAreaElement||target instanceof HTMLInputElement)||document.activeElement!==target||target.disabled||target.readOnly||composing.has(target))return;
    if(target instanceof HTMLInputElement&&!['text','search','url','tel','email'].includes(target.type))return;
    return target;
  };
  const start=(event:CompositionEvent)=>{invalidate();if(event.target)composing.add(event.target);};
  const end=(event:CompositionEvent)=>{if(event.target)composing.delete(event.target);};
  const keydown=(event:KeyboardEvent)=>{
    if(event.defaultPrevented||!event.ctrlKey||event.metaKey||event.altKey||event.isComposing||event.keyCode===229)return;
    if(!field(event.target))return;
    const key=event.key.toLowerCase();
    const command=key==='z'?(event.shiftKey?'redo':'undo'):key==='y'&&!event.shiftKey?'redo':undefined;
    if(!command)return;
    // execCommand preserves the WebView's native history; replacing .value does not.
    try{if(document.execCommand(command))event.preventDefault();}catch{/* Leave the default action available. */}
  };
  const paste=(event:ClipboardEvent)=>{
    const target=field(event.target);
    if(event.defaultPrevented||!target||event.clipboardData?.getData('text/plain')||!navigator.clipboard?.readText)return;
    const {value,selectionStart,selectionEnd}=target;
    const epoch=++generation,origin=context();
    event.preventDefault();
    // Native paste events can omit OS clipboard data. Read only on explicit paste.
    void navigator.clipboard.readText().then(text=>{
      if(!text)return;
      // Do not overwrite a different draft/range if the user continued editing.
      if(epoch!==generation||origin!==context()||field(target)!==target||target.value!==value||target.selectionStart!==selectionStart||target.selectionEnd!==selectionEnd)return;
      document.execCommand('insertText',false,text);
    }).catch(error=>{if(epoch===generation&&origin===context())report(error);});
  };
  document.addEventListener('focusout',invalidate,true);
  document.addEventListener('beforeinput',invalidate,true);
  document.defaultView?.addEventListener('blur',invalidate);
  document.addEventListener('compositionstart',start,true);
  document.addEventListener('compositionend',end,true);
  // Card editors stop bubbling at their panel, so observe the focused native field.
  document.addEventListener('keydown',keydown,true);
  document.addEventListener('paste',paste,true);
  return()=>{
    invalidate();
    document.removeEventListener('focusout',invalidate,true);
    document.removeEventListener('beforeinput',invalidate,true);
    document.defaultView?.removeEventListener('blur',invalidate);
    document.removeEventListener('compositionstart',start,true);
    document.removeEventListener('compositionend',end,true);
    document.removeEventListener('keydown',keydown,true);
    document.removeEventListener('paste',paste,true);
  };
}
