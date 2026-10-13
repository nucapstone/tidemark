import { describe, expect, it } from 'vitest'

import * as letters from '../../../lib/shared/drawing/letters.ts'
import * as paint   from '../../../lib/shared/drawing/paint.ts'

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

  it('names the class a letter shares with the same letter inside a formula among its classes', () => {
    for (const length of LENGTHS) {
      expect(letters.lettered(length).split(' ')).toContain(letters.tinted(length))
    }
  })

  it('serves KaTeX’s math italic, each length in the text ramp step the palette holds at 4.5:1', () => {
    expect(letters.lettersCss()).toMatchInlineSnapshot(`
      ":root { --tm-font-math: KaTeX_Math; }
      .tm-length { font-family: var(--tm-font-math); font-size: 1.21em; font-style: italic; }
      .tm-length-d { color: var(--tm-celadon-text); }
      .tm-length-h { color: var(--tm-apricot-text); }
      .tm-length-z { color: var(--tm-ube-text); }"
    `)
  })
})
