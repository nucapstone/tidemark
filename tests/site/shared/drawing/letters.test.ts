import { readFileSync }  from 'node:fs'
import { createRequire } from 'node:module'

import values                   from '@tidemark/kit/manifest.json' with { type: 'json' }
import { describe, expect, it } from 'vitest'

import * as letters from '../../../../docs/.vitepress/lib/shared/drawing/letters.ts'
import * as paint   from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { Sheet }    from '../../common/sheet/sheet.ts'

const required = createRequire(import.meta.url)

const LENGTHS = Object.keys(paint.LENGTHS) as paint.Length[]

describe('the lengths', () => {
  it.each(LENGTHS)('reads %s as a length', length => {
    expect(letters.isLength(length)).toBe(true)
  })

  it.each(['x', 'hd', 'H', '', 'toString'])('reads %j as no length', text => {
    expect(letters.isLength(text)).toBe(false)
  })
})

describe('a length’s letter among words', () => {
  it('carries one class every letter shares and one naming its length', () => {
    const classes = LENGTHS.map(length => letters.lettered(length).split(' '))
    expect(new Set(classes.map(([shared]) => shared)).size).toBe(1)
    expect(new Set(classes.map(([, named]) => named)).size).toBe(LENGTHS.length)
  })

  it.for(LENGTHS)('names the class the letter %s shares with the same letter inside a formula among its classes', length => {
    expect(letters.lettered(length).split(' ')).toContain(letters.tinted(length))
  })

  it('sets a lone letter at the declared size KaTeX sets a formula at', () => {
    const katex = Sheet.read(readFileSync(required.resolve('katex/dist/katex.css'), 'utf8'))
    expect(katex.declaredFor('katex').font?.values).toContain(values.properties.formula)
  })

  it('serves KaTeX’s math italic, each length in the text ramp step the palette holds at 4.5:1', () => {
    expect(letters.lettersCss()).toMatchInlineSnapshot(`
      ":root { --tm-font-math: KaTeX_Math; }
      .tm-length { font-family: var(--tm-font-math); font-size: var(--tm-formula); font-style: italic; }
      .tm-length-d { color: var(--tm-celadon-text); }
      .tm-length-h { color: var(--tm-apricot-text); }
      .tm-length-z { color: var(--tm-ube-text); }"
    `)
  })
})
