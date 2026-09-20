import { paletteCss } from '../shared/palette.ts'

const MODULE   = 'virtual:tidemark-palette.css'
const RESOLVED = `\0${MODULE}`

interface PalettePlugin {
  load      : (id: string) => string | undefined
  name      : string
  resolveId : (id: string) => string | undefined
}

export function palettePlugin(): PalettePlugin {
  return {
    load      : id => id === RESOLVED ? paletteCss() : undefined,
    name      : 'tidemark-palette',
    resolveId : id => id === MODULE ? RESOLVED : undefined
  }
}
