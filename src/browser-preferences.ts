import {z} from 'zod';
import {backgroundSchema} from './settings';
import {gridSettingsSchema} from './grid-settings';
import {deskFontsSchema,readFontDefaults} from './desk-fonts';
import {uiStorage} from './ui-storage';

export const browserPreferencesKey='tabletop.browser.preferences.v1';
const schema=z.object({
  uiFont:deskFontsSchema.shape.sans,
  background:backgroundSchema.optional(),
  grid:gridSettingsSchema.optional(),
  fonts:deskFontsSchema.optional(),
}).strict();
export type BrowserPreferences=z.infer<typeof schema>;

export function readBrowserPreferences():BrowserPreferences{
  try{
    const raw=uiStorage().getItem(browserPreferencesKey);
    if(raw)return schema.parse(JSON.parse(raw));
  }catch{/* Invalid or unavailable storage cannot prevent opening a desk. */}
  return {uiFont:''};
}

// Until a default is explicitly set, keep following the last font choice
// (including choices made by MCP). Merely opening a file never changes it.
export function browserDefaults(prefs:BrowserPreferences){
  const {background,grid,fonts}=prefs;
  return structuredClone({
    ...(background&&{background}),...(grid&&{grid}),fonts:fonts??readFontDefaults(),
  });
}

export function saveBrowserPreferences(value:BrowserPreferences){
  const prefs=schema.parse(value);
  uiStorage().setItem(browserPreferencesKey,JSON.stringify(prefs));
}
