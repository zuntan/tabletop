import { t } from './i18n';
import {desktopMode} from './runtime-mode';
import {nativeChoiceDialog,nativeConfirmationActive} from './native-message-box';
import './confirm-dialog.css';

let dismiss: (()=>void)|undefined;
export const isConfirmDialogOpen=()=>!!dismiss||nativeConfirmationActive();
export const cancelConfirmDialog=()=>dismiss?.();

/** A single modal, with cancellation as the initial and dismissal action. */
export function choiceDialog<T extends string>(options:{title:string;message:string;choices:readonly {value:T;label:string;danger?:boolean}[];cancel:T;list?:boolean;input?:{label:string;value:string;onAccept:(value:string)=>boolean}}):Promise<T>{
  // Never stack confirmations or queue an action the human has not seen.
  if(isConfirmDialogOpen())return Promise.resolve(options.cancel);
  const cancel=options.choices.find(c=>c.value===options.cancel);
  if(!cancel)throw new Error('A cancellation choice is required');
  if(desktopMode&&!options.input&&options.choices.length<=3){return nativeChoiceDialog(options,cancel=>{dismiss=cancel;}).finally(()=>{dismiss=undefined;});}
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const dialog=document.createElement('dialog');dialog.id='confirm-dialog';dialog.className='confirm-dialog';
  dialog.setAttribute('aria-labelledby','confirm-dialog-title');dialog.setAttribute('aria-describedby','confirm-dialog-message');
  const heading=document.createElement('div');heading.className='confirm-dialog-heading';
  const title=document.createElement('h2');title.id='confirm-dialog-title';title.textContent=options.title;
  const close=document.createElement('button');close.type='button';close.className='confirm-dialog-close';close.textContent='×';close.setAttribute('aria-label',t('files:close'));
  heading.append(title,close);
  const message=document.createElement('p');message.id='confirm-dialog-message';message.textContent=options.message;
  const actions=document.createElement('div');actions.className='confirm-dialog-actions';
  // Keep the cancel action focused without scrolling a long list down to the last item.
  const list=options.list?document.createElement('div'):undefined;
  if(list)list.className='confirm-dialog-list';
  const input=options.input?document.createElement('input'):null;
  if(input){input.type='text';input.value=options.input!.value;input.setAttribute('aria-label',options.input!.label);input.className='confirm-dialog-input';}
  dialog.append(heading,message);if(input)dialog.append(input);if(list)dialog.append(list);dialog.append(actions);
  return new Promise<T>(resolve=>{
    let done=false;
    const finish=(value:T)=>{
      if(done)return;done=true;dismiss=undefined;
      if(dialog.open)dialog.close();dialog.remove();
      if(previous?.isConnected&&!previous.matches(':disabled')&&previous.getClientRects().length)previous.focus({preventScroll:true});
      resolve(value);
    };
    dismiss=()=>finish(options.cancel);
    const buttons=options.choices.map(choice=>{
      const button=document.createElement('button');button.type='button';button.textContent=choice.label;button.dataset.dialogChoice=choice.value;
      if(choice.danger)button.classList.add('confirm-dialog-danger');
      if(choice.value===options.cancel){button.autofocus=true;button.classList.add('confirm-dialog-cancel');}
      button.onclick=()=>{if(choice.value!==options.cancel&&input&&!options.input!.onAccept(input.value)){input.focus();return;}finish(choice.value);};
      (list&&choice.value!==options.cancel?list:actions).append(button);
      return button;
    });
    close.onclick=()=>finish(options.cancel);
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish(options.cancel);});
    dialog.addEventListener('close',()=>finish(options.cancel));
    // Keep Tab inside the choices, including at the browser's focus-cycle boundary.
    dialog.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.key==='Tab'){
        const focusable:HTMLElement[]=[close,...(input?[input]:[]),...buttons].filter(button=>!button.disabled);
        const index=focusable.indexOf(document.activeElement as HTMLButtonElement);
        const next=(index+(event.shiftKey?-1:1)+focusable.length)%focusable.length;
        event.preventDefault();focusable[next].focus();
      }
    });
    dialog.addEventListener('keyup',event=>event.stopPropagation());
    for(const type of ['copy','cut','paste'])dialog.addEventListener(type,event=>event.stopPropagation());
    document.body.append(dialog);
    try{dialog.showModal();buttons[options.choices.indexOf(cancel)].focus();}
    catch{finish(options.cancel);}
  });
}

export function confirmAction(title:string,message:string,action:string){
  return choiceDialog({title,message,cancel:'cancel',choices:[{value:'confirm',label:action},{value:'cancel',label:t('files:cancel')}]}).then(value=>value==='confirm');
}

export const confirmUnsavedChanges=()=>choiceDialog({
  title:t('files:unsavedTitle'),message:t('files:unsavedMessage'),cancel:'cancel',
  choices:[{value:'save',label:t('files:saveSwitch')},{value:'discard',label:t('files:discardSwitch'),danger:true},{value:'cancel',label:t('files:cancel')}],
});

export async function askFilePath(title:string,value:string){
  let path='';
  const choice=await choiceDialog({title,message:t('files:pathMessage'),cancel:'cancel',choices:[{value:'accept',label:t('files:accept')},{value:'cancel',label:t('files:cancel')}],input:{label:t('files:pathLabel'),value,onAccept:value=>{path=value.trim();return !!path&&path.endsWith('.tabletop');}}});
  return choice==='accept'?path:null;
}
