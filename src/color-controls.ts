import {uiStorage} from './ui-storage';
import { propertyEditable } from './property-selection';
import { t, languageChangeEvent } from './i18n';
import { uiText, uiAttribute, type UiKey } from './i18n/dom';
import {swatches, recommendedSwatches, paletteColors} from './color-palettes';
export {swatches, recommendedSwatches} from './color-palettes';
import {isStyledLink} from './link-values';
import Pickr from '@simonwep/pickr';
import '@simonwep/pickr/dist/themes/nano.min.css';
import type { DeskObject, Operation } from './model';
import { isConnector, isShape } from './geometry';

type Role = 'fill' | 'stroke' | 'text';
const names = { fill: 'paint:fill', stroke: 'paint:stroke', text: 'paint:text' } as const;
function field(object: DeskObject, role: Role): 'fill' | 'stroke' | 'textColor' | null {
  if (object.type === 'label') return role === 'text' ? 'textColor' : role;
  if (role === 'fill') return object.type === 'clip' || object.type === 'wayfinder' || isShape(object) || (['text','file'].includes(object.type)||isStyledLink(object)) ? 'fill' : null;
  if (role === 'stroke') return object.type === 'wayfinder' || isShape(object) || isConnector(object) || (['text','file'].includes(object.type)||isStyledLink(object)) ? 'stroke' : null;
  return isShape(object) || (['text','file'].includes(object.type)||isStyledLink(object)) || (object.type==='link'&&!object.deskPath&&object.linkDisplay!=='qr') ? 'textColor' : null;
}
export function colorOperations(objects: DeskObject[], role: Role, color: string): Operation[] {
  const seen = new Set<string>();
  return objects.flatMap<Operation>(object => {
    const key = field(object, role);
    if (object.type === 'label' && object.seriesId && key) {
      if (seen.has(object.seriesId)) return [];
      seen.add(object.seriesId);
      return [{ kind: 'series_update', id: object.seriesId, patch: { [key]: color } }];
    }
    return key ? [{ kind: 'update' as const, id: object.id, patch: { [key]: color } }] : [];
  });
}

/** A thin adapter around Pickr's existing swatch picker, shared by all object types. */
export function createColorControls(container: HTMLElement, apply: (operations: Operation[]) => void, prefix = '', options: { roles?: Role[]; names?: Partial<Record<Role, UiKey>>; allowTransparent?: boolean; popupContainer?:HTMLElement; paletteRole?: keyof typeof recommendedSwatches; commonOnly?: boolean } = {}) {
  let objects: DeskObject[] = [];
  let selection = '';
  const compact = !!container.closest('nav');
  const captions = { ...names, ...options.names };
  const controls = (options.roles ?? ['fill', 'stroke', 'text'] as Role[]).map(role => {
    const row = document.createElement('div'); row.className = 'color-control';
    const label = document.createElement('span'); uiText(label, captions[role]);
    const button = document.createElement('button'); button.type = 'button';
    button.className = 'color-trigger'; button.dataset.colorRole = `${prefix}${role}`;
    uiAttribute(button, 'aria-label', 'paint:colorLabel', { name: captions[role] }); button.setAttribute('aria-haspopup', 'dialog');
    const dot = document.createElement('span'); dot.className = 'color-dot';
    const value = document.createElement('span'); value.className = 'color-value'; button.append(dot, value);
    if (compact) {
      label.className = 'tool-caption'; uiText(label, captions[role]);
      button.classList.add('tool-button'); button.append(label); row.append(button);
    } else row.append(label, button);
    container.append(row);
    let ready = false;
    const pickr = Pickr.create({
      el: button, container:options.popupContainer??'body', useAsButton: true, theme: 'nano', appClass: `tabletop-palette palette-${prefix}${role}`,
      default: '#ffffff', defaultRepresentation: 'HEXA', swatches, comparison: false, closeOnScroll: true,
      components: { palette: false, preview: false, hue: false, opacity: false, interaction: {} },
      i18n: { 'ui:dialog': t('paint:colorPalette', { name: t(captions[role]) }), 'btn:swatch': t('paint:swatch') },
    });
    const eligible = () => !options.commonOnly || objects.length < 2 || objects.every(o => field(o, role) !== null && propertyEditable(o, role === 'text' ? 'textColor' : role, objects, objects.length > 1));
    let openedSelection = '';
    const fingerprint = () => JSON.stringify(objects.map(o=>[o.id,o[role === 'text' ? 'textColor' : role]]).sort());
    const change = (color: string) => { if (!eligible() || openedSelection && openedSelection !== fingerprint()) { pickr.hide(); return; } apply(colorOperations(objects, role, color)); pickr.hide(); button.focus(); };
    const sync = () => {
      const applicable = !eligible() ? [] : objects.flatMap(object => { const key = field(object, role); return key ? [object[key]] : []; });
      const unique = [...new Set(applicable)];
      const color = unique.length === 1 ? unique[0] : null;
      row.hidden = !applicable.length; button.disabled = !applicable.length;
      button.dataset.color = color ?? 'mixed';
      dot.style.backgroundColor = color ?? 'transparent';
      dot.style.setProperty('--swatch-color',color??'transparent');
      dot.classList.toggle('transparent', color === 'transparent'); dot.classList.toggle('mixed', color === null && !options.commonOnly);
      value.textContent = color === 'transparent' ? t('paint:transparent') : color ?? (options.commonOnly ? '#------' : t('paint:mixed'));
      button.title = t('paint:colorValue', { name: t(captions[role]), value: value.textContent });
      if (ready) {
        pickr.setColor(color === 'transparent' || !color ? null : color, true);
        const popup = document.querySelector<HTMLElement>(`.palette-${prefix}${role}`)!;
        popup.querySelector<HTMLButtonElement>('.transparent-choice')?.setAttribute('aria-pressed', String(color === 'transparent'));
        popup.querySelectorAll<HTMLButtonElement>('.pcr-swatches button').forEach((swatch, i) => {
          swatch.setAttribute('aria-pressed', String(color?.toLowerCase() === swatches[i]));
        });
      }
    };
    pickr.on('init', () => {
      ready = true;
      const popup = document.querySelector<HTMLElement>(`.palette-${prefix}${role}`)!;
      const transparent = document.createElement('button'); transparent.type = 'button';
      transparent.className = 'transparent-choice'; uiText(transparent, 'paint:noColor');
      transparent.onclick = () => change('transparent'); if(options.allowTransparent !== false) popup.prepend(transparent);
      popup.querySelectorAll<HTMLButtonElement>('.pcr-swatches button').forEach((swatch, i) => {
        swatch.title = swatches[i]; swatch.setAttribute('aria-label', `${t(captions[role])} ${swatches[i]}`);
      });
      const paletteRole=options.paletteRole??role;
      const modeKey=`tabletop.palette.${paletteRole}.mode`;
      let mode='recommended';
      const switches=document.createElement('div');switches.className='palette-modes';switches.setAttribute('role','group');uiAttribute(switches,'aria-label','paint:paletteMode');
      const updateMode=()=>{
        try{mode=uiStorage().getItem(modeKey)==='all'?'all':'recommended';}catch{/* In-memory fallback. */}
        for(const tab of switches.querySelectorAll<HTMLButtonElement>('button'))tab.setAttribute('aria-pressed',String(tab.dataset.mode===mode));
        const colors=paletteColors(paletteRole,mode==='all'?'all':'recommended');
        popup.querySelectorAll<HTMLButtonElement>('.pcr-swatches button').forEach((swatch,i)=>{
          swatch.hidden=!colors.includes(swatches[i]);swatch.style.order=String(colors.indexOf(swatches[i]));
        });
        popup.dataset.paletteMode=mode;
        requestAnimationFrame(()=>{
          if(!pickr.isOpen())return;
          const rect=popup.getBoundingClientRect();
          const top=parseFloat(popup.style.top)||rect.top,left=parseFloat(popup.style.left)||rect.left;
          popup.style.top=`${top+Math.max(0,8-rect.top)-Math.max(0,rect.bottom-innerHeight+8)}px`;
          popup.style.left=`${left+Math.max(0,8-rect.left)-Math.max(0,rect.right-innerWidth+8)}px`;
        });
      };
      for(const [value,label] of [['recommended','paint:recommended'],['all','paint:all']] as const){
        const tab=document.createElement('button');tab.type='button';tab.dataset.mode=value;uiText(tab,label);
        tab.onclick=()=>{mode=value;try{uiStorage().setItem(modeKey,mode);}catch{/* In-memory fallback. */}updateMode();};switches.append(tab);
      }
      popup.prepend(switches);pickr.on('show',updateMode);updateMode();
      sync();
    }).on('swatchselect', (color: Pickr.HSVaColor) => change(color.toHEXA().toString().slice(0, 7).toLowerCase()))
      .on('show', () => { openedSelection = fingerprint(); button.setAttribute('aria-expanded', 'true'); })
      .on('hide', () => button.setAttribute('aria-expanded', 'false'));
    const translate = () => { sync(); const popup = document.querySelector<HTMLElement>(`.palette-${prefix}${role}`); if (popup) { popup.setAttribute('aria-label', t('paint:colorPalette', { name: t(captions[role]) })); popup.querySelectorAll<HTMLButtonElement>('.pcr-swatches button').forEach((swatch, i) => swatch.setAttribute('aria-label', `${t(captions[role])} ${swatches[i]}`)); } };
    document.addEventListener(languageChangeEvent, translate);
    return { sync, hide: () => pickr.hide(), destroy:()=>{document.removeEventListener(languageChangeEvent, translate);pickr.destroyAndRemove();} };
  });
  return {
    update(selected: DeskObject[]) {
      const key = selected.map(o => o.id).join('|');
      if (key !== selection) controls.forEach(control => control.hide());
      objects = selected; selection = key;
      container.hidden = !objects.some(o => (options.roles ?? ['fill','stroke','text'] as Role[]).some(role => field(o,role) !== null));
      controls.forEach(control => control.sync());
    },
    close:()=>controls.forEach(control=>control.hide()),
    destroy:()=>controls.forEach(control=>control.destroy()),
    isOpen: () => !!document.querySelector('.tabletop-palette.visible'),
  };
}
