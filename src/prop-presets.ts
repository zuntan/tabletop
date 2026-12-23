import definitions from './prop-catalog.json';
import en from './i18n/en/props.json';
import ja from './i18n/ja/props.json';

/** Stable material metadata; placed copies never depend on catalog names or sources. */
export const propPresets = (Object.keys(definitions) as (keyof typeof definitions)[]).map(id => ({id, ...definitions[id]}));
export type PropPreset = typeof propPresets[number];

/** MCP uses English; the UI supplies its creation language explicitly. Never rewrites placed copies. */
export function localizedPropPreset(preset: PropPreset, language: 'en' | 'ja' = 'en') {
  const {name, description} = (language === 'ja' ? ja : en).presets[preset.id];
  return {...preset, name, description};
}
