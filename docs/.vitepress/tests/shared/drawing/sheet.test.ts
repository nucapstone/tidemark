import { describe, expect, it } from 'vitest'

import * as paint                            from '../../../lib/shared/drawing/paint.ts'
import { themedCss }                        from '../../../lib/shared/drawing/sheet.ts'
import { CHAIN }                             from '../../../lib/shared/drawing/schemas.ts'
import { fmt }                               from '../../../lib/shared/drawing/svg.ts'
import { COMMITTED, THEMED }                 from '../../common/drawing/drawn.ts'
import { attributeOf, carrying, elementsIn } from '../../common/harness/markup.ts'
import { Sheet }                             from '../../common/sheet/sheet.ts'

const FILE = COMMITTED.measurement_sum!.file

describe('the rules the site serves', () => {
  it('reads custom properties it defines for both schemes', () => {
    const tokens = THEMED.declaredFor('dark', 'tr')
    for (const slot of paint.SLOTS) {
      expect(tokens[paint.slotted(slot)]).toBeDefined()
      expect(THEMED.reads).toContain(paint.slotted(slot))
    }
  })

  it.each(Object.entries(paint.LENGTHS))('paints %s’s heads and letter in its line’s %s', (length, slot) => {
    const filled = (mark: paint.Mark) =>
      THEMED.declaredFor(paint.tone(length as paint.Length), paint.of(mark)).fill?.reads
    expect([filled('arrow'), filled('serif')]).toStrictEqual([[paint.slotted(slot)], [paint.slotted(slot)]])
  })

  it('points every slot at the palette property the site declares rather than at a hex', async () => {
    const dark = THEMED.declaredFor('dark', 'tr')
    expect(await themedCss()).not.toMatch(/#[\da-f]{6}/u)
    for (const slot of paint.SLOTS) {
      expect(dark[paint.slotted(slot)]?.reads).toStrictEqual([`--tm-${paint.PAINTS.dark[slot]}`])
      expect(THEMED.reads).toContain(`--tm-${paint.PAINTS.light[slot]}`)
    }
  })

  it.each(paint.MARKS)('paints %s through a rule of its own', mark => {
    expect(THEMED.classes).toContain(paint.of(mark))
  })

  it('hides the lanterns except where the page’s root carries October', async () => {
    const css = await themedCss()
    expect(css).toMatch(/\.tr-lanterns \{\s*display: none;\s*\}/u)
    expect(css).toMatch(/\.tr-lanterns:where\(\[data-october\], \[data-october\] \*\) \{\s*display: inline;\s*\}/u)
  })
})

describe('standalone', () => {
  const held = elementsIn(FILE)

  it('states its size, so a page reserves the room before the file loads', () => {
    const root = elementsIn(FILE)[0]!.node
    expect([attributeOf(root, 'width'), attributeOf(root, 'height')])
      .toStrictEqual([String(CHAIN.width), String(CHAIN.height)])
  })

  it('paints its own paper and its own dark scheme, which an embedded image cannot inherit', () => {
    expect(carrying(held, 'class', 'tr-paper').node.tag).toBe('rect')
    expect(FILE).toContain('@media (prefers-color-scheme: dark)')
  })

  it('writes each rule once and the slots once per scheme', () => {
    expect(FILE.match(/\.tr-paper \{/gu)).toHaveLength(1)
    expect(FILE.match(/--tr-ground:/gu)).toHaveLength(2)
  })

  it('declares every value its rules read, and no other', () => {
    const [own] = [...FILE.matchAll(/<style>([\s\S]*)<\/style>/gu)].map(([, css]) => css!)
    const sheet = Sheet.read(own!)
    const read  = [...sheet.reads].filter(name => name.startsWith('--tm-')).toSorted()
    expect(Object.keys(sheet.declaredFor()).filter(name => name.startsWith('--tm-')).toSorted())
      .toStrictEqual(read)
  })

  it('carries only the rules for the classes the drawing carries', () => {
    expect(FILE).not.toContain('.tr-coast')
  })

  it('trims the drawing to the paper, so no fill runs past a rounded corner', () => {
    expect(carrying(held, 'id', 'tr-paper').node.tag).toBe('clipPath')
    expect(carrying(held, 'clip-path', 'url(#tr-paper)').node.tag).toBe('g')
  })

  it('ends on a newline, so the committed file reads as text', () => {
    expect(FILE.endsWith('\n')).toBe(true)
  })

  it.each(paint.FOCUSES)('lays the %s frame’s paper at the corner that frame starts from', focus => {
    const { drawing, file } = COMMITTED[`error_${focus}`]!
    const [left, top]       = drawing.box
    const paper             = carrying(elementsIn(file), 'class', 'tr-paper').node
    expect([attributeOf(paper, 'x'), attributeOf(paper, 'y')])
      .toStrictEqual([fmt(left + 0.5), fmt(top + 0.5)])
  })
})
