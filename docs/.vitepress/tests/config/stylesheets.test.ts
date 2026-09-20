import { describe, expect, it } from 'vitest'

import { palettePlugin } from '../../lib/config/palette-plugin.ts'
import { paletteCss }    from '../../lib/shared/palette.ts'

const { load, resolveId } = palettePlugin()

describe('palettePlugin', () => {
  it('serves the palette stylesheet under its virtual module id', () => {
    expect(load(resolveId('virtual:tidemark-palette.css')!)).toBe(paletteCss())
  })

  it.each(['./styles/tokens.css', 'virtual:other.css'])('leaves %s to the next resolver', id => {
    expect(resolveId(id)).toBeUndefined()
    expect(load(id)).toBeUndefined()
  })
})
