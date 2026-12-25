import {getUiLanguage} from './i18n';
import './desktop-context-menu.css';

const commands={
  undo:['元に戻す','Undo','Z'],redo:['やり直す','Redo','Shift+Z'],
  cut:['切り取り','Cut','X'],copy:['コピー','Copy','C'],
  paste:['貼り付け','Paste','V'],selectAll:['すべて選択','Select All','A'],
};
type Command=keyof typeof commands;
type Action=()=>void|Promise<void>;
export type ContextActions=Partial<Record<Command,Action|false>>;
type Field=HTMLInputElement|HTMLTextAreaElement;
const selectable='#desk-file-status,.approval dd,.agent-box strong,.agent-box code';
const browserNative='a,input,textarea,select,button,[contenteditable]:not([contenteditable=false]),[data-markdown-link],[data-open-url],[data-open-desk],[data-open-media]';

function fieldActions(field:Field,valid:()=>boolean):ContextActions {
  const editable=!field.readOnly;
  const {selectionStart:start,selectionEnd:end,selectionDirection:direction}=field;
  const restore=()=>{
    if(start!==null&&end!==null&&(field.selectionStart!==start||field.selectionEnd!==end))
      field.setSelectionRange(start,end,direction??'none');
  };
  const selected=field.selectionStart===null?!getSelection()?.isCollapsed:field.selectionStart!==field.selectionEnd;
  const exec=(name:Command)=>()=>{if(valid()){restore();document.execCommand(name);}};
  return {
    undo:editable&&document.queryCommandEnabled('undo')&&exec('undo'),
    redo:editable&&document.queryCommandEnabled('redo')&&exec('redo'),
    cut:editable&&selected&&exec('cut'),copy:selected&&exec('copy'),
    paste:editable&&asyncPaste,selectAll:!!field.value&&(()=>field.select()),
  };
  async function asyncPaste(){
    if(!valid())return;
    restore();
    const {value,selectionStart,selectionEnd}=field;
    // Let the WebView handle paste when possible, keeping its native undo history.
    let handled=false;
    const onPaste=()=>{handled=true;};
    window.addEventListener('paste',onPaste,true);
    try{if(document.execCommand('paste')||handled)return;}
    finally{window.removeEventListener('paste',onPaste,true);}
    const text=await navigator.clipboard.readText();
    if(text&&valid()&&field.value===value&&field.selectionStart===selectionStart&&field.selectionEnd===selectionEnd)
      document.execCommand('insertText',false,text);
  }
}

/** Keep focus and the native selection on the source, including inside modal dialogs. */
export function installContextMenu(report:(error:unknown)=>void,desk?:(event:MouseEvent,target:Element)=>ContextActions|undefined,scope:'application'|'desk'='application'){
  const browser=scope==='desk';
  if(!browser)document.documentElement.classList.add('has-context-menu');
  const menu=document.createElement('div');
  menu.id='desktop-context';menu.popover='manual';menu.setAttribute('role','menu');
  let active:HTMLButtonElement|undefined, composing=false, epoch=0;
  const inside=(e:Event)=>e.target instanceof Node&&menu.contains(e.target);
  const close=()=>{
    if(!menu.isConnected)return;
    menu.hidePopover();menu.remove();menu.replaceChildren();active=undefined;
  };
  const highlight=(button?:HTMLButtonElement)=>{
    active?.removeAttribute('data-active');active=button;
    active?.setAttribute('data-active','');
  };
  window.addEventListener('compositionstart',()=>{composing=true;epoch++;close();},true);
  window.addEventListener('compositionend',()=>{composing=false;},true);
  window.addEventListener('blur',()=>{epoch++;close();});
  window.addEventListener('resize',close);
  window.addEventListener('focusin',()=>{epoch++;close();},true);
  window.addEventListener('beforeinput',()=>{epoch++;close();},true);
  window.addEventListener('wheel',e=>{if(!inside(e))close();},true);
  window.addEventListener('pointerdown',e=>{
    if(inside(e)){e.stopImmediatePropagation();e.preventDefault();return;}
    close();
  },true);
  window.addEventListener('mousedown',e=>{
    if(inside(e)){e.preventDefault();e.stopImmediatePropagation();}
    else if(e.button===2&&e.target instanceof Element){
      if(browser){
        if(e.target.closest('.markdown-text[data-text-selection]')&&!e.target.closest(browserNative))e.preventDefault();
        return;
      }
      // WebKitGTK can move the caret after dispatching contextmenu.
      if(e.target.closest('.markdown-text[data-text-selection],'+selectable)||
         (e.target===document.activeElement&&e.target.matches('input,textarea')))e.preventDefault();
    }
  },true);
  window.addEventListener('keydown',e=>{
    if(!menu.isConnected)return;
    if(e.key==='Tab'||e.ctrlKey||e.metaKey||e.altKey){close();return;}
    e.preventDefault();e.stopImmediatePropagation();
    if(e.key==='Escape'){close();return;}
    if(e.key==='Enter'||e.key===' '){active?.click();return;}
    const choices=[...menu.querySelectorAll<HTMLButtonElement>('button:enabled')];
    if(!choices.length)return;
    const i=active?choices.indexOf(active):-1;
    if(e.key==='ArrowDown'||e.key==='Home')highlight(choices[e.key==='Home'?0:(i+1)%choices.length]);
    if(e.key==='ArrowUp'||e.key==='End')highlight(choices[e.key==='End'||i<=0?choices.length-1:i-1]);
    active?.scrollIntoView({block:'nearest'});
  },true);
  window.addEventListener('contextmenu',e=>{
    if(!browser)e.preventDefault();
    close();
    const target=e.target;
    if(composing||!(target instanceof Element))return;
    let actions:ContextActions|undefined;
    const field=target.closest<Field>('textarea,input:not([type]),input:is([type=text],[type=url],[type=search],[type=number],[type=email],[type=tel],[type=password])');
    if(browser){
      // Leave links, native editing and touch selection to the browser. Only
      // suppress its menu when the canvas actually offers an alternative.
      if(e.defaultPrevented||target.closest(browserNative)||('pointerType' in e&&e.pointerType==='touch'))return;
      actions=desk?.(e,target);
      if(actions)e.preventDefault();
    }else if(field&&!field.disabled){
      if(document.activeElement!==field)field.focus({preventScroll:true});
      const token=epoch;
      actions=fieldActions(field,()=>epoch===token&&!composing&&field===document.activeElement&&field.isConnected);
    }else if(target.closest(selectable)){
      const selection=getSelection(),source=target.closest(selectable)!;
      actions={copy:!!selection&&!selection.isCollapsed&&source.contains(selection.anchorNode)&&source.contains(selection.focusNode)&&(()=>{document.execCommand('copy');})};
    }else actions=desk?.(e,target);
    if(!actions)return;
    const source=target.closest('.markdown-text[data-text-selection],'+selectable);
    const selection=getSelection();
    const range=source&&selection?.rangeCount&&source.contains(selection.anchorNode)?selection.getRangeAt(0).cloneRange():null;
    const mac=/Mac/.test(navigator.platform);
    for(const name of Object.keys(actions) as Command[]){
      const run=actions[name],button=document.createElement('button');
      if((name==='cut'||name==='selectAll')&&menu.childElementCount)menu.append(document.createElement('hr'));
      button.type='button';button.tabIndex=-1;button.disabled=!run;
      button.dataset.command=name;button.setAttribute('role','menuitem');
      const [ja,en,key]=commands[name];
      button.textContent=getUiLanguage()==='ja'?ja:en;
      const shortcut=document.createElement('kbd');
      shortcut.textContent=(mac?'⌘':'Ctrl+')+key;
      button.append(shortcut);
      button.onpointermove=()=>highlight(run?button:undefined);
      button.onclick=event=>{
        event.stopPropagation();close();
        if(source&&!source.isConnected)return;
        if(name==='copy'&&range&&selection){selection.removeAllRanges();selection.addRange(range);}
        if(run)try{void Promise.resolve(run()).catch(report);}catch(error){report(error);}
      };
      menu.append(button);
    }
    (target.closest('dialog[open]')??document.body).append(menu);
    menu.showPopover();
    const {width,height}=menu.getBoundingClientRect();
    menu.style.left=Math.max(0,Math.min(e.clientX,innerWidth-width))+'px';
    menu.style.top=Math.max(0,Math.min(e.clientY,innerHeight-height))+'px';
  },true);
}
