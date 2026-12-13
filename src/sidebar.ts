import { t, languageChangeEvent } from './i18n';
import { uiText, uiAttribute, type UiKey } from './i18n/dom';
export function createSidebar(app: HTMLElement, connection=true,desktop=false) {
  const aside = app.querySelector<HTMLElement>('aside')!;
  aside.id = 'sidebar'; uiAttribute(aside, 'aria-label', 'controls:sidebar');
  const sections = [...aside.querySelectorAll<HTMLElement>(':scope > section')];
  const tabs = document.createElement('div'); tabs.className = 'sidebar-tabs';
  tabs.setAttribute('role', 'tablist'); uiAttribute(tabs, 'aria-label', 'controls:sidebarTabs');
  const panels = document.createElement('div'); panels.className = 'sidebar-panels';
  const objectFilter = document.createElement('section'); objectFilter.id = 'object-filter'; objectFilter.className = 'object-filter'; objectFilter.hidden = true;
  const filterTitle = document.createElement('h2'); uiText(filterTitle, 'controls:filter'); objectFilter.append(filterTitle);
  const applySwitch = document.createElement('button'); applySwitch.id = 'object-filter-apply'; applySwitch.type = 'button';
  applySwitch.setAttribute('role', 'switch'); uiAttribute(applySwitch, 'aria-label', 'controls:applyFilter'); applySwitch.setAttribute('aria-checked', 'false');
  const applyLabel = document.createElement('span'); uiText(applyLabel, 'controls:applyFilter');
  const applyTrack = document.createElement('span'); applyTrack.className = 'thinking-switch-track'; applyTrack.setAttribute('aria-hidden', 'true');
  const applyState = document.createElement('span'); applyState.className = 'thinking-switch-state'; applyState.textContent = 'OFF'; applyState.setAttribute('aria-hidden', 'true');
  applySwitch.append(applyLabel, applyTrack, applyState);
  applySwitch.onkeydown = event => event.stopPropagation();
  applySwitch.onclick = () => {
    const enabled = applySwitch.getAttribute('aria-checked') !== 'true';
    applySwitch.setAttribute('aria-checked', String(enabled)); applyState.textContent = enabled ? 'ON' : 'OFF';
    notifyFilterChange('apply');
  };
  const applyRow = document.createElement('div'); applyRow.className = 'object-filter-apply-row'; applyRow.append(applySwitch);
  const categories = document.createElement('div'); categories.className = 'object-filter-categories';
  categories.setAttribute('role', 'group'); uiAttribute(categories, 'aria-label', 'controls:filterTargets');
  const notifyFilterChange = (kind: 'apply' | 'category') => app.dispatchEvent(new CustomEvent('object-filter-change', { detail: { kind } }));
  for (const [id, label] of ['files', 'clips', 'pins', 'text', 'shapes', 'lines', 'images', 'other'].map(id => [id, id])) {
    const button = document.createElement('button'); button.id = `object-filter-${id}`; button.type = 'button'; uiText(button, `controls:categories.${id}` as UiKey);
    button.setAttribute('aria-pressed', String(id === 'pins')); button.onclick = () => {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
      notifyFilterChange('category');
    };
    button.onkeydown = event => event.stopPropagation(); categories.append(button);
  }
  const bulkActions = document.createElement('div'); bulkActions.className = 'object-filter-bulk-actions';
  for (const [label, enabled] of [['All ON', true], ['All OFF', false]] as const) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
    button.id = enabled ? 'object-filter-all-on' : 'object-filter-all-off';
    button.onclick = () => {
      let changed = false;
      for (const categoryButton of categories.querySelectorAll<HTMLButtonElement>('button')) {
        if ((categoryButton.getAttribute('aria-pressed') === 'true') !== enabled) {
          categoryButton.setAttribute('aria-pressed', String(enabled)); changed = true;
        }
      }
      if (changed) notifyFilterChange('category');
    };
    button.onkeydown = event => event.stopPropagation(); bulkActions.append(button);
  }
  applyRow.append(bulkActions);
  objectFilter.append(applyRow, categories);
  const entries = [['properties', [sections[0], sections[1]]], ['alignment', [document.createElement('section')]], ['search', [document.createElement('section')]], ['objects', [sections[2]]],
    ['history', [sections[3]]], ['connection', [sections[4]]]] as const;
  const controls = entries.map(([id, content]) => {
    const tab = document.createElement('button'); tab.id = `tab-${id}`; uiText(tab, `controls:tabs.${id}`);
    tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', `panel-${id}`);
    const panel = document.createElement('div'); panel.id = `panel-${id}`; panel.className = 'sidebar-panel';
    panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id); panel.tabIndex = 0;
    if(id==='connection'&&!connection){tab.hidden=true;panel.hidden=true;}
    if(desktop&&(id==='alignment'||id==='search'))tab.hidden=true;
    panel.append(...content); tabs.append(tab); panels.append(panel);
    return { id, tab, panel };
  }).filter(item=>(connection||item.id!=='connection')&&(!desktop||!['alignment','search'].includes(item.id)));
  const heading = document.createElement('div'); heading.className = 'sidebar-heading';
  heading.append(tabs); aside.replaceChildren(heading, objectFilter, panels);
  const workspace = app.querySelector<HTMLElement>('#workspace')!;
  const toggle = document.createElement('button'); toggle.id = 'sidebar-toggle'; toggle.type = 'button';
  toggle.setAttribute('aria-controls', aside.id); heading.append(toggle);
  function visibility(show: boolean) {
    const focused = document.activeElement === toggle;
    aside.hidden = !show; app.classList.toggle('sidebar-hidden', !show);
    (show ? heading : workspace).append(toggle);
    toggle.setAttribute('aria-expanded', String(show));
    toggle.textContent = show ? '›' : '‹';
    toggle.title = show ? t('controls:hideSidebar') : t('controls:showSidebar'); toggle.setAttribute('aria-label', toggle.title);
    if (focused) toggle.focus({ preventScroll: true });
    app.dispatchEvent(new Event('sidebar-change'));
  }
  function select(id: string) {
    for (const item of controls) {
      const active = item.id === id;
      item.tab.setAttribute('aria-selected', String(active)); item.tab.tabIndex = active ? 0 : -1;
      item.panel.hidden = !active;
    }
    objectFilter.hidden = id !== 'objects';
    app.dispatchEvent(new Event('sidebar-change'));
  }
  toggle.onclick = () => visibility(aside.hidden);
  for (const { id, tab } of controls) tab.onclick = () => select(id);
  tabs.addEventListener('keydown', event => {
    const index = controls.findIndex(item => item.tab === event.target); if (index < 0) return;
    const next = event.key === 'ArrowRight' ? (index + 1) % controls.length : event.key === 'ArrowLeft'
      ? (index + controls.length - 1) % controls.length : event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); event.stopPropagation(); select(controls[next].id); controls[next].tab.focus();
  });
  // Explicit series settings should be visible even when another tab was chosen.
  app.addEventListener('click', event => {
    if ((event.target as Element).closest('#numbering-settings')) { visibility(true); select('properties');if(desktop)app.dispatchEvent(new CustomEvent('desktop-show-panel',{detail:'inspector'})); }
  });
  document.addEventListener(languageChangeEvent, () => { toggle.title = t(aside.hidden ? 'controls:showSidebar' : 'controls:hideSidebar'); toggle.setAttribute('aria-label', toggle.title); });
  visibility(true); select('properties');
  return {show(id:string){if(desktop&&(id==='alignment'||id==='search')){app.dispatchEvent(new CustomEvent('desktop-show-panel',{detail:id}));return;}visibility(true);select(id);}};
}
