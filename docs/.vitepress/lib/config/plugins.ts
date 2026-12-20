import tailwindcss                   from '@tailwindcss/vite'
import vueJsx                        from '@vitejs/plugin-vue-jsx'
import type { Plugin, PluginOption } from 'vite'

import { lettersCss }     from '../shared/drawing/letters.ts'
import { themedCss }      from '../shared/drawing/sheet.ts'
import { facesCss }       from '../shared/identity/faces.ts'
import { legacy }         from './layer.ts'
import { virtualModules } from './virtual.ts'

export { bundled }               from './bundled.ts'
export { DEFERRED }              from './deferred.ts'
export { KATEX }                 from './formulas.ts'
export { recorded, talkDefines } from './recording.ts'
export { talkHead }              from './talk-sheet.ts'

/**
 * The sheet the site's utilities are built from, which sets the order of the
 * cascade layers, under its path in the configuration's folder.
 */
const ENTRY = 'theme/tailwind/site.css'

/**
 * Each stylesheet a module writes, under the id the build imports it by.
 */
export const SHEETS: Readonly<Record<string, () => Promise<string> | string>> = {
  'virtual:tidemark-faces.css'    : facesCss,
  'virtual:tidemark-letters.css'  : lettersCss,
  'virtual:tidemark-recorder.css' : themedCss
}

/**
 * Whether the module `id` names is a stylesheet the build reads as CSS, meaning
 * a sheet or a component's own style block, rather than a sheet a module reads
 * as text, as an address, or as a string to inline.
 */
export function styled(id: string): boolean {
  const [file = '', query = ''] = id.split('?', 2)
  const asked = new URLSearchParams(query)
  return query.endsWith('lang.css') || file.endsWith('.css') && !['inline', 'raw', 'url'].some(key => asked.has(key))
}

/**
 * Builds the site's utilities through Tailwind and lays every other stylesheet
 * beneath them, where `entry` is the sheet or sheets the utilities are built
 * from, the site's own or a talk's that builds on it.
 */
export const layered = (entry: string | readonly string[] = ENTRY): PluginOption[] => [tailwindcss(), legacyLayer(entry)]

/**
 * Wraps every stylesheet the build reads in the `legacy` cascade layer except
 * `entry`, the sheet or sheets declaring or building Tailwind utilities, so
 * the default theme's, KaTeX's, the generated sheets, and the theme's own keep
 * their cascade among themselves, and each utility outranks every rule among
 * them but one marked `!important`.
 */
export function legacyLayer(entry: string | readonly string[] = ENTRY): Plugin {
  const entries = typeof entry === 'string' ? [entry] : entry
  return {
    enforce : 'pre',
    name    : 'tidemark-legacy-layer',

    transform(code, id) {
      const file = id.split('?', 1)[0]!
      return entries.some(path => file.endsWith(path)) || !styled(id) ? null : { code: legacy(code), map: null }
    }
  }
}

/**
 * Serves each generated stylesheet as a virtual module, so it joins the hashed
 * stylesheet the build writes rather than repeating in every page's head, and
 * no sheet is ever kept as a file beside its source.
 */
export const stylesheets = () => virtualModules(SHEETS, 'tidemark-stylesheets')

/**
 * Builds every component written as TSX through Vue's JSX plugin, which
 * strips its types through Vite's own transform rather than Babel's.
 */
export const components = (): Plugin => vueJsx({ tsTransform: 'built-in' })
