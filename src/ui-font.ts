import './desktop-font.css';

/** Keep UI typography separate from Markdown, diagram and export fonts. */
export function applyUiFont(font:string){
  const root=document.documentElement;
  if(font)root.style.setProperty('--desktop-ui-font',font+', system-ui, sans-serif');
  else root.style.removeProperty('--desktop-ui-font');
  root.toggleAttribute('data-ui-font',!!font);
}
