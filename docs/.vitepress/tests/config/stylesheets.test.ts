import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { stylesheets }          from '../../lib/config/stylesheets.ts'
import { facesCss }             from '../../lib/shared/identity/faces.ts'
import { lettersCss }           from '../../lib/shared/drawing/letters.ts'
import { themedCss }            from '../../lib/shared/drawing/paint.ts'
import { paletteCss }           from '../../lib/shared/palette.ts'
import { timingCss }            from '../../lib/shared/timing.ts'
import { Sheet }                from '../common/sheet/sheet.ts'

const THEME               = readFileSync(new URL('../../theme/index.ts', import.meta.url), 'utf8')
const TOKENS              = readFileSync(new URL('../../theme/styles/tokens.css', import.meta.url), 'utf8')
const { load, resolveId } = stylesheets()

describe('stylesheets', () => {
  it.each([
    { sheet: facesCss,   virtual: 'virtual:tidemark-faces.css'    },
    { sheet: lettersCss, virtual: 'virtual:tidemark-letters.css'  },
    { sheet: paletteCss, virtual: 'virtual:tidemark-palette.css'  },
    { sheet: themedCss,  virtual: 'virtual:tidemark-recorder.css' },
    { sheet: timingCss,  virtual: 'virtual:tidemark-timing.css'   }
  ])('serves $virtual under its own module id, which the theme imports', ({ sheet, virtual }) => {
    expect(load(resolveId(virtual)!)).toBe(sheet())
    expect(THEME.split('\n')).toContain(`import '${virtual}'`)
  })

  it.each(['./styles/tokens.css', 'virtual:other.css'])('leaves %s to the next resolver', id => {
    expect(resolveId(id)).toBeUndefined()
    expect(load(id)).toBeUndefined()
  })

  it('serves the drawings’ font stacks for the site’s own faces to fall back on', () => {
    const served = Object.keys(Sheet.read(themedCss()).declaredFor())
      .filter(name => name.startsWith('--tm-font-'))
    const read   = [...Sheet.read(facesCss()).reads].filter(name => name.startsWith('--tm-font-'))
    expect(served).toStrictEqual(['--tm-font-mono', '--tm-font-serif'])
    expect(Object.keys(Sheet.read(TOKENS).declaredFor()).filter(name => served.includes(name)))
      .toStrictEqual([])
    expect(read.toSorted()).toStrictEqual(served)
  })
})
