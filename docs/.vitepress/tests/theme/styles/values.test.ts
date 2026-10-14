import { describe, expect, it } from 'vitest'

import { COMMITTED, THEMED } from '../../common/drawn.ts'
import { stylesIn }          from '../../common/markup.ts'
import { Sheet }             from '../../common/sheet/sheet.ts'

describe('the declared values a sheet reads', () => {
  it('reads each length, stroke width, and time a sheet writes out, but no zero and no declared value', () => {
    expect(Sheet.read('.a { gap: 0; margin-top: 2px; stroke-width: 1.5; transition: color 0s 200ms; '
                    + 'padding: var(--tm-space-4); --tm-space-4: 4px; --tw-x: 3rem }').literals.toSorted())
      .toStrictEqual(['--tw-x: 3rem', 'margin-top: 2px', 'stroke-width: 1.5px', 'transition: 200ms'])
  })

  it('reads the rules one cascade layer holds apart from every other', () => {
    expect(Sheet.read('@layer a { .x { b: c } } @layer b { .y { b: c } } .z { b: c }').layer('b').classes)
      .toStrictEqual(new Set(['y']))
  })

  it('draws every mark on a page from a declared length', () => {
    expect(THEMED.literals).toStrictEqual([])
  })

  it.each(Object.entries(COMMITTED))('draws %s from the declared lengths it carries alone', (_, { file }) => {
    expect(stylesIn(file).flatMap(css => Sheet.read(css).literals)).toStrictEqual([])
  })
})
