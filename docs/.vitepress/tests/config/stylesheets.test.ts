import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { legacyLayer, stylesheets } from '../../lib/config/stylesheets.ts'
import { lettersCss }               from '../../lib/shared/drawing/letters.ts'
import { themedCss }                from '../../lib/shared/drawing/sheet.ts'
import { facesCss }                 from '../../lib/shared/identity/faces.ts'
import { Sheet }                    from '../common/sheet/sheet.ts'

const THEME               = readFileSync(new URL('../../theme/index.ts', import.meta.url), 'utf8')
const TOKENS              = readFileSync(new URL('../../theme/styles/tokens.css', import.meta.url), 'utf8')
const { load, resolveId } = stylesheets()

describe('stylesheets', () => {
  it.each([
    { sheet: facesCss,   virtual: 'virtual:tidemark-faces.css'    },
    { sheet: lettersCss, virtual: 'virtual:tidemark-letters.css'  },
    { sheet: themedCss,  virtual: 'virtual:tidemark-recorder.css' }
  ])('serves $virtual under its own module id, which the theme imports', async ({ sheet, virtual }) => {
    expect(await load(resolveId(virtual)!)).toBe(await sheet())
    expect(THEME.split('\n')).toContain(`import '${virtual}'`)
  })

  it.each(['./styles/tokens.css', 'virtual:other.css'])('leaves %s to the next resolver', id => {
    expect(resolveId(id)).toBeUndefined()
    expect(load(id)).toBeUndefined()
  })

  it('serves the drawings’ font stacks for the site’s own faces to fall back on', async () => {
    const served = Object.keys(Sheet.read(await themedCss()).declaredFor())
      .filter(name => name.startsWith('--tm-font-'))
    const read   = [...Sheet.read(facesCss()).reads].filter(name => name.startsWith('--tm-font-'))
    expect(served).toStrictEqual(['--tm-font-mono', '--tm-font-serif'])
    expect(Object.keys(Sheet.read(TOKENS).declaredFor()).filter(name => served.includes(name)))
      .toStrictEqual([])
    expect(read.toSorted()).toStrictEqual(served)
  })
})

describe('legacyLayer', () => {
  const { transform } = legacyLayer()
  const layered       = (code: string, id: string): unknown =>
    (transform as (code: string, id: string) => unknown)(code, id)

  it('lays a sheet beneath the utilities, importing what it imports into the same layer', () => {
    expect(layered("@import 'a.css';\n.b { c: d }", '/x/theme/styles/page.css')).toStrictEqual({
      code : "@import 'a.css' layer(legacy);\n@layer legacy {\n\n.b { c: d }\n}\n",
      map  : null
    })
  })

  it('lays a component’s own style block beneath the utilities as it lays a sheet', () => {
    expect(layered('.b { c: d }', '/x/Badge.vue?vue&type=style&index=0&lang.css')).not.toBeNull()
  })

  it.each([
    { id: '/x/theme/tailwind/site.css',      reading: 'the sheet declaring the layers'       },
    { id: '/x/theme/styles/page.css?raw',    reading: 'a sheet a module reads as text'       },
    { id: '/x/theme/styles/page.css?url',    reading: 'a sheet a module reads as an address' },
    { id: '/x/theme/styles/page.css?inline', reading: 'a sheet a module inlines'             },
    { id: '/x/theme/index.ts',               reading: 'a module that is no sheet'            }
  ])('leaves $reading as it stands', ({ id }) => {
    expect(layered('.b { c: d }', id)).toBeNull()
  })
})
