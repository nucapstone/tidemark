import { describe, expect, it } from 'vitest'

import * as letters    from '../../lib/shared/letters.ts'
import * as paint      from '../../lib/shared/paint.ts'
import { TEXT }        from '../../lib/shared/palette.ts'
import { declaredFor } from '../common/sheet.ts'

const LENGTHS = Object.keys(paint.LENGTHS) as paint.Length[]

describe('a length’s letter among words', () => {
  it('carries one class every letter shares and one naming its length', () => {
    const classes = LENGTHS.map(length => letters.lettered(length).split(' '))
    expect(new Set(classes.map(([shared]) => shared)).size).toBe(1)
    expect(new Set(classes.map(([, named]) => named)).size).toBe(LENGTHS.length)
  })

  it.each(LENGTHS)('takes %s in the text step of its color, which the palette holds at 4.5:1', length => {
    const { dark, light } = TEXT[paint.PAINTED[paint.LENGTHS[length]]]
    const named           = letters.lettered(length).split(' ').at(-1)!
    expect(declaredFor(letters.lettersCss(), named).color!.reads)
      .toStrictEqual([`--tm-${light}`, `--tm-${dark}`])
  })

  it('serves the italic of the drawings’ serif and one color per length', () => {
    expect(letters.lettersCss()).toMatchInlineSnapshot(`
      ".tm-length { font-family: Georgia, "Times New Roman", serif; font-style: italic; }
      .tm-length-d { color: light-dark(var(--tm-celadon-deep), var(--tm-celadon)); }
      .tm-length-h { color: light-dark(var(--tm-apricot-deep), var(--tm-apricot)); }
      .tm-length-z { color: light-dark(var(--tm-ube-ink), var(--tm-ube-lift)); }"
    `)
  })
})
