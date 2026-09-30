import type { Plugin } from 'vite'

import { facesCss }   from '../shared/identity/faces.ts'
import { lettersCss } from '../shared/drawing/letters.ts'
import { themedCss }  from '../shared/drawing/paint.ts'
import { paletteCss } from '../shared/palette.ts'
import { timingCss }  from '../shared/timing.ts'

const SHEETS: Readonly<Record<string, () => string>> = {
  'virtual:tidemark-faces.css'    : facesCss,
  'virtual:tidemark-letters.css'  : lettersCss,
  'virtual:tidemark-palette.css'  : paletteCss,
  'virtual:tidemark-recorder.css' : themedCss,
  'virtual:tidemark-timing.css'   : timingCss
}

/**
 * Serves each generated stylesheet as a virtual module, so it joins the hashed
 * stylesheet the build writes rather than repeating in every page's head, and
 * no sheet is ever kept as a file beside its source. The id each one resolves
 * to opens on a null byte, which is how Vite marks a module no file stands
 * behind.
 */
export function stylesheets() {
  return {
    load      : (id: string) => id.startsWith('\0') ? SHEETS[id.slice(1)]?.() : undefined,
    name      : 'tidemark-stylesheets',
    resolveId : (id: string) => id in SHEETS ? `\0${id}` : undefined
  } satisfies Plugin
}
