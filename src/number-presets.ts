import { t } from './i18n';
import { uiText, uiAttribute, type UiKey } from './i18n/dom';

type PresetInput = HTMLInputElement | HTMLSelectElement;
// A Properties palette must keep the target/value snapshot from when it opened.
const presetGuards = new WeakMap<PresetInput, () => () => boolean>();
export function setPresetGuard(input: PresetInput, capture: () => () => boolean) {
  presetGuards.set(input, capture);
}

export const numberPresets = {
  clipSize: [32,64,96],
  clipOffset: [0,16,32,64,128],
  clipOffsetPercent: [10,30,60,90,100],
  junctionRounding: [0, 48, 96, 192, 384],
  strokeWidth: [1, 2, 4, 8, 16],
  fontSize: [12, 16, 24, 32, 48, 64],
  fillOpacity: [100, 90, 70, 50, 30],
  cornerRadius: [0, 4, 8, 16, 24],
  padding: [0, 8, 16, 24, 32],
} as const;

/** A small palette of values; keep the existing input and its commit behavior. */
export function addNumberPresets(input: HTMLInputElement, values: readonly number[], label: string, labelKey?: UiKey) {
  return addPresetPalette(input, values.map(String), label, labelKey);
}

export function addPresetPalette(input: HTMLInputElement | HTMLSelectElement, values: readonly string[], label: string, labelKey?: UiKey) {
  labelKey ??= input.closest('label')?.querySelector(':scope > [data-i18n]')?.getAttribute('data-i18n') as UiKey | undefined;
  const currentLabel = () => labelKey ? t(labelKey) : label;
  const wrapper = document.createElement('span'); wrapper.className = 'number-presets';
  const menu = document.createElement('button'); menu.type = 'button'; menu.className = 'number-preset-menu';
  uiText(menu, 'tools:preset');
  menu.setAttribute('aria-label', t('tools:presetTitle', { name: currentLabel() })); menu.title = menu.getAttribute('aria-label')!;
  if (labelKey) for (const attribute of ['title', 'aria-label'] as const) uiAttribute(menu, attribute, 'tools:presetTitle', { name: labelKey });
  const popup = document.createElement('div'); popup.className = 'number-preset-palette'; popup.popover = 'auto';
  popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', t('tools:presetTitle', { name: currentLabel() }));
  if (labelKey) uiAttribute(popup, 'aria-label', 'tools:presetTitle', { name: labelKey });
  const heading = document.createElement('div'); heading.className = 'number-preset-heading';
  if (labelKey) uiText(heading, labelKey); else heading.textContent = label;
  const choices = document.createElement('div'); choices.className = 'number-preset-choices';
  popup.append(heading, choices); document.body.append(popup);
  menu.setAttribute('aria-haspopup', 'dialog'); menu.setAttribute('aria-expanded', 'false');
  let anchorTop = 0, anchorLeft = 0;
  let canApply = () => true;
  const hide = () => { if (popup.matches(':popover-open')) popup.hidePopover(); menu.setAttribute('aria-expanded', 'false'); };
  const choiceLabel = (value: string) => input.name === 'clipSize'
    ? t(value === '32' ? 'tools:small' : value === '64' ? 'tools:medium' : 'tools:large', { value })
    : input.name === 'junctionRounding'
      ? value === '0' ? t('tools:noRounding') : t(value === '48' ? 'tools:small' : value === '96' ? 'tools:medium' : value === '192' ? 'tools:large' : 'tools:extraLarge', { value })
      : value;
  for (const value of values) {
    const choice = document.createElement('button'); choice.type = 'button';
    choice.textContent = choiceLabel(value);
    choice.dataset.value = String(value);
    choice.onclick = () => {
      if (input.disabled || !canApply()) { hide(); return; }
      input.value = String(value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      hide(); menu.focus({ preventScroll: true });
    };
    choices.append(choice);
  }
  input.before(wrapper); wrapper.append(input, menu);
  menu.disabled = input.disabled;
  const observer = new MutationObserver(() => {
    menu.disabled = input.disabled;
    if (input.disabled || !menu.checkVisibility()) hide();
  });
  observer.observe(input, { attributes: true, attributeFilter: ['disabled'] });
  menu.onclick = event => {
    event.preventDefault();
    if (popup.matches(':popover-open')) { hide(); return; }
    if (input.disabled) return;
    canApply = presetGuards.get(input)?.() ?? (() => true);
    const title = t('tools:presetTitle', { name: currentLabel() });
    menu.title = title; menu.setAttribute('aria-label', title); popup.setAttribute('aria-label', title);
    if (input.name === 'clipSize' || input.name === 'junctionRounding')
      for (const choice of choices.querySelectorAll<HTMLButtonElement>('button')) choice.textContent = choiceLabel(choice.dataset.value!);
    if(input.name==='clipOffsetPercent'){
      const previous=(input.form?.elements.namedItem('clipOffsetMode') as HTMLSelectElement|null)?.value==='percent';
      const buttons=[...choices.querySelectorAll<HTMLButtonElement>('button')];
      buttons.sort((a,b)=>previous?Number(b.dataset.value)-Number(a.dataset.value):Number(a.dataset.value)-Number(b.dataset.value));
      for(const button of buttons){button.textContent=previous?(button.dataset.value==='100'?t('tools:noGap'):`${button.dataset.value}%`):button.dataset.value!;choices.append(button);}
    }
    choices.querySelectorAll<HTMLButtonElement>('button').forEach(choice => choice.setAttribute('aria-pressed', String(input.value === choice.dataset.value)));
    popup.showPopover();
    menu.setAttribute('aria-expanded', 'true');
    const anchor = menu.getBoundingClientRect(), rect = popup.getBoundingClientRect();
    anchorTop = anchor.top; anchorLeft = anchor.left;
    popup.style.left = `${Math.max(8, Math.min(anchor.right - rect.width, innerWidth - rect.width - 8))}px`;
    popup.style.top = `${Math.max(8, Math.min(anchor.bottom + 6, innerHeight - rect.height - 8))}px`;
    (choices.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? choices.querySelector<HTMLButtonElement>('button'))?.focus({ preventScroll: true });
  };
  popup.addEventListener('toggle', () => menu.setAttribute('aria-expanded', String(popup.matches(':popover-open'))));
  popup.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); hide(); menu.focus({ preventScroll: true }); }
  });
  function onScroll(event:Event) {
    if (!popup.matches(':popover-open') || event.target instanceof Node && popup.contains(event.target)) return;
    // A click can scroll the trigger into view before opening, with its scroll event delivered later.
    const anchor = menu.getBoundingClientRect();
    if (Math.abs(anchor.top - anchorTop) > 0.5 || Math.abs(anchor.left - anchorLeft) > 0.5) hide();
  }
  window.addEventListener('resize', hide);
  document.addEventListener('scroll', onScroll, true);
  function dispose(){
    hide();
    observer.disconnect();
    window.removeEventListener('resize', hide);
    document.removeEventListener('scroll', onScroll, true);
    popup.remove();
  }
  return { menu, choices, popup, wrapper, dispose };
}

export function addFormNumberPresets(form: HTMLFormElement) {
  for (const [name, values] of Object.entries(numberPresets)) {
    const input = form.elements.namedItem(name) as HTMLInputElement | null;
    if (input) addNumberPresets(input, values, input.closest('label')?.firstChild?.textContent?.trim() || name);
  }
}
