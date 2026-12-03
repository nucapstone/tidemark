import { words }                from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import * as paint                            from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { rasterSheet, rastered, themedCss }  from '../../../../docs/.vitepress/lib/shared/drawing/sheet.ts'
import { FACES }                             from '../../../../docs/.vitepress/lib/shared/identity/faces.ts'
import { PALETTE }                           from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { SHEET }                             from '../../../../docs/.vitepress/lib/shared/reel/reel.ts'
import { COMMITTED, THEMED }                 from '../../common/drawing/drawn.ts'
import { attributeOf, carrying, elementsIn } from '../../common/harness/markup.ts'
import { Sheet }                             from '../../common/sheet/sheet.ts'

/**
 * The measurement chain a page embeds, beside the file committed for it.
 */
const SUM      = COMMITTED.measurement_sum!
const FILE     = SUM.file
/**
 * The measurement chain as a reel rasterizes it with a day of the reel's own
 * set beside it, beside the sheet written for it in the dark scheme with the
 * reel's own utilities.
 */
const RASTERED = {
  ...SUM.drawing,
  marks: [...SUM.drawing.marks, words('1', { class: 'tr-cycle-day' })]
}
const RASTER   = await rasterSheet([RASTERED], 'dark', [SHEET])

describe('the rules the site serves', () => {
  it.for([...paint.SLOTS, 'land', 'sea', 'sink'] as const)('reads the custom property it defines for %s in both schemes', slot => {
    expect([THEMED.declaredFor('dark', 'tr')[paint.slotted(slot)], THEMED.reads.has(paint.slotted(slot))])
      .toStrictEqual([expect.anything(), true])
  })

  it('mixes the terrain’s slots in the browser, in oklab', async () => {
    expect(await themedCss()).toMatch(/--tr-land:\s*color-mix\(in oklab/u)
  })

  it.each(Object.entries(paint.LENGTHS))('paints %s’s heads and letter in its line’s %s', (length, slot) => {
    const filled = (mark: paint.Mark) =>
      THEMED.declaredFor(paint.tone(length as paint.Length), paint.of(mark)).fill?.reads
    expect([filled('arrow'), filled('serif')]).toStrictEqual([[paint.slotted(slot)], [paint.slotted(slot)]])
  })

  it('writes no slot as a hex', async () => {
    expect(await themedCss()).not.toMatch(/#[\da-f]{6}/u)
  })

  it.for(paint.SLOTS)('points %s at the palette property the site declares in each scheme', slot => {
    expect([THEMED.declaredFor('dark', 'tr')[paint.slotted(slot)]?.reads, THEMED.reads.has(`--tm-${paint.PAINTS.light[slot]}`)])
      .toStrictEqual([[`--tm-${paint.PAINTS.dark[slot]}`], true])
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

/**
 * Reads the custom properties `mark`'s rules declare outside the dark scheme.
 */
const lightOf = (mark: string) => Object.fromEntries(
  THEMED.rules.filter(rule => rule.names(mark) && !rule.names('dark')).flatMap(rule => rule.declared).map(one => [one.name, one])
)

describe('the card’s sky and flare', () => {
  it.each([
    ['tr-cycle-sky', '--tr-sky-high'],
    ['tr-cycle-sky', '--tr-sky-low'],
    ['tr-cycle-flare', '--tr-flare-arm'],
    ['tr-cycle-flare', '--tr-flare-core'],
    ['tr-cycle-flare', '--tr-flare-halo'],
    ['tr-cycle-flare', '--tr-flare-head'],
    ['tr-cycle-flare', '--tr-flare-span'],
    ['tr-cycle-flare', '--tr-flare-tint']
  ] as const)('gives %s its own %s under each scheme', (mark, token) => {
    const dark = THEMED.declaredFor('dark', mark)[token]
    expect(dark?.reads).toBeDefined()
    expect(dark?.reads).not.toStrictEqual(lightOf(mark)[token]?.reads)
  })
})

describe('standalone', () => {
  const held = elementsIn(FILE)

  it('states its size, so a page reserves the room before the file loads', () => {
    const root = elementsIn(FILE)[0]!.node
    expect([attributeOf(root, 'width'), attributeOf(root, 'height')])
      .toStrictEqual([String(SUM.drawing.box[2]), String(SUM.drawing.box[3])])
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
})

describe('a sheet a rasterizer reads', () => {
  const sheet = RASTER
  const drawn = RASTERED

  it.each([
    { form: 'a custom property', pattern: /var\(|--t[mr]-/u },
    { form: 'an :is() selector', pattern: /:is\(/u },
    { form: 'a mixed color', pattern: /color-mix\(/u },
    { form: 'a CIE or Oklab color', pattern: /\b(?:ok)?l(?:ab|ch)\(/u },
    { form: 'the font shorthand', pattern: /[{;]\s*font:/u },
    { form: 'a scheme’s media query', pattern: /@media/u }
  ])('writes no $form, which resvg reads none of', ({ pattern }) => {
    expect(sheet).not.toMatch(pattern)
  })

  it('leads each font stack with the face the site sets it in, which resvg finds by its family alone', () => {
    expect(sheet).toContain(`font-family: ${FACES.numerals.family},`)
  })

  it('paints the root’s slots in the dark scheme’s colors alone', () => {
    expect(sheet).toContain(PALETTE[paint.PAINTS.dark.ground])
    expect(sheet).not.toContain(PALETTE[paint.PAINTS.light.ground])
  })

  it('paints every class the drawing carries, and the further utilities named', () => {
    const { classes } = Sheet.read(sheet)
    const named       = [paint.of('sea'), paint.of('serif'), 'tr-cycle-day']
    expect(named.filter(name => !classes.has(name))).toStrictEqual([])
  })

  it('writes the drawing under one root carrying its box, its words, and the sheet', () => {
    const [root, style] = elementsIn(rastered(drawn, sheet)).map(({ node }) => node)
    const attributes    = ['class', 'width', 'height', 'aria-label'].map(name => attributeOf(root!, name))
    expect([...attributes, style!.tag])
      .toStrictEqual(['tr', String(drawn.box[2]), String(drawn.box[3]), drawn.label, 'style'])
  })

  it.each([
    { step: 0, written: '0' },
    { step: 55, written: '0.55' }
  ])('writes the declared opacity step $step as the number $written, since resvg reads no custom property', ({ step, written }) => {
    const marked = { ...drawn, marks: [`<circle fill-opacity="${paint.opacityOf(step / 100)}"/>`] }
    expect(rastered(marked, sheet)).toContain(`fill-opacity="${written}"`)
  })
})

describe('the paper a drawing lays', () => {
  it('paints a drawing paper from a custom property the dark class redefines', () => {
    expect(THEMED.declaredFor('tr-paper').fill?.reads).toContain('--tr-ground')
    expect(THEMED.declaredFor('dark', 'tr')['--tr-ground']).toBeDefined()
  })
})

describe('the marks on a turned coin', () => {
  it('takes the pointer over the still circle about each mark', () => {
    expect(THEMED.declaredFor('tr-disk-reach')['pointer-events']?.values).toStrictEqual(['all'])
  })
})
