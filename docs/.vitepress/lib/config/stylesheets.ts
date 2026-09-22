import { paletteCss } from '../shared/palette.ts'
import { themedCss }  from '../shared/paint.ts'

export interface Stylesheets {
  load      : (id: string) => string | undefined
  name      : string
  resolveId : (id: string) => string | undefined
}

const SHEETS: Readonly<Record<string, () => string>> = {
  'virtual:tidemark-palette.css'  : paletteCss,
  'virtual:tidemark-recorder.css' : recorderSheet
}

export function recorderSheet(): string {
  return themedCss()
}

const resolved = (id: string): string => `\0${id}`

/**
 * Serves each generated stylesheet as a virtual module, so it joins the
 * hashed stylesheet the build writes rather than repeating in every page's
 * head, and neither sheet is ever kept as a file beside its source.
 */
export function stylesheets(): Stylesheets {
  return {
    load      : id => id.startsWith('\0') ? SHEETS[id.slice(1)]?.() : undefined,
    name      : 'tidemark-stylesheets',
    resolveId : id => id in SHEETS ? resolved(id) : undefined
  }
}
