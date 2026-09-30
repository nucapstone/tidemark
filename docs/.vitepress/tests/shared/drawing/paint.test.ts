import { wcagContrast }         from 'culori'
import { describe, expect, it } from 'vitest'

import * as drawings                         from '../../../lib/shared/drawing/drawings.ts'
import * as paint                            from '../../../lib/shared/drawing/paint.ts'
import * as palette                          from '../../../lib/shared/palette.ts'
import { CHAIN }                             from '../../../lib/shared/drawing/schemas.ts'
import { fmt }                               from '../../../lib/shared/svg.ts'
import { attributeOf, carrying, elementsIn } from '../../common/markup.ts'
import { leastOnSheer }                      from '../../common/sheer.ts'
import { declaredFor, readsIn }              from '../../common/sheet.ts'

const SEEN       = ['accent', 'deep', 'faint', 'ink', 'pulse', 'sand', 'solve', 'stand', 'trace'] as const
const SEEN_UNDER = palette.SCHEMES.flatMap(scheme => SEEN.map(slot => ({ scheme, slot })))

const rootOf = (markup: string) => elementsIn(markup)[0]!.node

const painted = (slot: paint.Slot, scheme: palette.Scheme): string =>
  palette.shadeOf(paint.PAINTS[scheme][slot], scheme)

describe('the rules', () => {
  it('paints every slot from a color the palette declares', () => {
    for (const scheme of palette.SCHEMES) {
      for (const slot of paint.SLOTS) expect(painted(slot, scheme)).toMatch(/^#[0-9a-f]{6}$/u)
    }
  })

  it.each(SEEN_UNDER)(
    'holds $slot at the non-text ratio on $scheme',
    ({ scheme, slot }) => {
      expect(wcagContrast(painted(slot, scheme), painted('ground', scheme)))
        .toBeGreaterThanOrEqual(palette.CONTRASTS.mark)
    }
  )

  // Each widget on the front page sets its marks on the sheer surface, over any line of water beneath.
  it.each(SEEN_UNDER)(
    'holds $slot at the non-text ratio on the sheer surface under $scheme',
    ({ scheme, slot }) => {
      expect(leastOnSheer(painted(slot, scheme), scheme)).toBeGreaterThanOrEqual(palette.CONTRASTS.mark)
    }
  )

  it('serves the site one rule set reading custom properties it defines for both schemes', () => {
    const sheet  = paint.themedCss()
    const tokens = declaredFor(sheet, 'dark', 'tr')
    const reads  = readsIn(sheet)
    for (const slot of paint.SLOTS) {
      expect(tokens[`--tr-${slot}`]).toBeDefined()
      expect(reads).toContain(`--tr-${slot}`)
    }
  })

  it.each(Object.entries(paint.LENGTHS))('paints %s’s heads and letter in its line’s %s', (length, slot) => {
    const filled = (mark: paint.Mark) =>
      declaredFor(paint.themedCss(), paint.tone(length as paint.Length), paint.of(mark)).fill?.reads
    expect([filled('arrow'), filled('serif')]).toStrictEqual([[`--tr-${slot}`], [`--tr-${slot}`]])
  })

  it('points every slot at the palette property the site declares rather than at a hex', () => {
    const sheet = paint.themedCss()
    const dark  = declaredFor(sheet, 'dark', 'tr')
    expect(sheet).not.toMatch(/#[\da-f]{6}/u)
    for (const slot of paint.SLOTS) {
      expect(dark[`--tr-${slot}`]?.reads).toStrictEqual([`--tm-${paint.PAINTS.dark[slot]}`])
      expect(readsIn(sheet)).toContain(`--tm-${paint.PAINTS.light[slot]}`)
    }
  })
})

describe('standalone', () => {
  const file = paint.standalone(drawings.measurementChain())
  const held = elementsIn(file)

  it('states its size, so a page reserves the room before the file loads', () => {
    const root = rootOf(file)
    expect([attributeOf(root, 'width'), attributeOf(root, 'height')])
      .toStrictEqual([String(CHAIN.width), String(CHAIN.height)])
  })

  it('paints its own paper and its own dark scheme, which an embedded image cannot inherit', () => {
    expect(carrying(held, 'class', 'tr-paper').node.tag).toBe('rect')
    expect(file).toContain('@media (prefers-color-scheme: dark)')
  })

  it('writes each rule once and the slots once per scheme', () => {
    expect(file.match(/\.tr-paper \{/gu)).toHaveLength(1)
    expect(file.match(/--tr-ground:/gu)).toHaveLength(2)
  })

  it('trims the drawing to the paper, so no fill runs past a rounded corner', () => {
    expect(carrying(held, 'id', 'tr-paper').node.tag).toBe('clipPath')
    expect(carrying(held, 'clip-path', 'url(#tr-paper)').node.tag).toBe('g')
  })

  it('ends on a newline, so the committed file reads as text', () => {
    expect(file.endsWith('\n')).toBe(true)
  })

  it.each(paint.FOCUSES)('lays the %s frame’s paper at the corner that frame starts from', focus => {
    const drawing     = drawings.errorFrame(focus)
    const [left, top] = drawing.box
    const paper       = carrying(elementsIn(paint.standalone(drawing)), 'class', 'tr-paper').node
    expect([attributeOf(paper, 'x'), attributeOf(paper, 'y')])
      .toStrictEqual([fmt(left + 0.5), fmt(top + 0.5)])
  })
})

describe('embedded', () => {
  const drawing = drawings.measurementChain()

  it.each([
    { given: 'a stretch of water', heard: 'a stretch of water' },
    { given: '',                   heard: drawing.label        }
  ])('names the drawing $heard where the page gives $given', ({ given, heard }) => {
    expect(attributeOf(rootOf(paint.embedded(drawing, given)), 'aria-label')).toBe(heard)
  })
})
