import { describe, expect, it } from 'vitest'

import { stylesheets }  from '../../lib/config/stylesheets.ts'
import { paletteCss }   from '../../lib/shared/palette.ts'
import { recorderSheet }    from '../../lib/config/stylesheets.ts'

const { load, resolveId } = stylesheets()

describe('stylesheets', () => {
  it.each([
    { sheet: paletteCss, virtual: 'virtual:tidemark-palette.css'  },
    { sheet: recorderSheet,  virtual: 'virtual:tidemark-recorder.css' }
  ])('serves $virtual under its own module id', ({ sheet, virtual }) => {
    expect(load(resolveId(virtual)!)).toBe(sheet())
  })

  it.each(['./styles/tokens.css', 'virtual:other.css'])('leaves %s to the next resolver', id => {
    expect(resolveId(id)).toBeUndefined()
    expect(load(id)).toBeUndefined()
  })
})
