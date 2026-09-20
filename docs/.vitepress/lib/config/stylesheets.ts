import { paletteCss }  from '../shared/palette.ts'
import { themedCss }   from '../shared/paint.ts'
import { stripMotion } from '../shared/strip.ts'

/** What the recorder's sheet carries, meaning the marks and the motion the strip runs on. */
export const recorderSheet = (): string => [themedCss(), stripMotion()].join('\n')

/** Each sheet a page reads by importing its virtual module rather than a file. */
const SHEETS: Readonly<Record<string, () => string>> = {
  'virtual:tidemark-palette.css'  : paletteCss,
  'virtual:tidemark-recorder.css' : recorderSheet
}

const resolved = (id: string): string => `\0${id}`

export interface Stylesheets {
  load      : (id: string) => string | undefined
  name      : string
  resolveId : (id: string) => string | undefined
}

/**
 * Serves each generated stylesheet as a virtual module, so it joins the
 * hashed stylesheet the build writes rather than repeating in every page's
 * head, and neither sheet is ever kept as a file beside its source.
 */
export function stylesheets(): Stylesheets {
  return {
    load      : id => Object.entries(SHEETS).find(([name]) => resolved(name) === id)?.[1](),
    name      : 'tidemark-stylesheets',
    resolveId : id => id in SHEETS ? resolved(id) : undefined
  }
}
