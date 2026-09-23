import { describe, expect, it } from 'vitest'

import { FIGURES }    from '../../lib/config/figures.ts'
import { coastChart } from '../../lib/shared/coast.ts'
import { heroStrip }  from '../../lib/shared/hero.ts'
import * as marks     from '../../lib/shared/marks.ts'
import * as paint     from '../../lib/shared/paint.ts'
import { STRIP }      from '../../lib/shared/strip-schemas.ts'
import { READINGS }   from '../../theme/components/strip-key.ts'
import { attributeOf, carrying, classesOf, elementsIn, marksIn } from '../common/markup.ts'
import { classesIn }  from '../common/sheet.ts'

/**
 * The two classes the sheet names that hold its tokens rather than painting a
 * mark, since `.dark .tr` is where every custom property is set and neither
 * half of it is a mark.
 */
const TOKENED = new Set(['dark', 'tr'])

/**
 * Every mark anything on the site actually draws, which is each committed
 * figure on its own paper, the strip beneath the splash, the chart of the
 * network, each swatch the strip's key sets beside its words, and the swatches
 * of the survey's band, its benchmark, and the gauge the cadence starts from,
 * which the panels, the inputs, and the cadence set beside theirs.
 */
const carried = (): Set<string> => new Set([
  ...Object.values(FIGURES).map(draw => paint.standalone(draw())),
  heroStrip(),
  coastChart(),
  ...READINGS.map(reading => marks.key(reading.mark)),
  ...(['band', 'bench', 'gauge'] as const).map(marks.key)
].flatMap(drawn => Array.from(marksIn(drawn))).filter(name => name.startsWith('tr-')))

const declared = (): Set<string> =>
  new Set([...classesIn(paint.themedCss())].filter(name => !TOKENED.has(name)))

const water = (): number => 300

describe('the marks the sheet declares', () => {
  // The sheet writes a rule for every mark it declares, so what can fail is whether anything draws one.
  it('declares no mark that nothing on the site draws', () => {
    const drawn = carried()
    expect([...declared()].filter(mark => !drawn.has(mark)).toSorted()).toStrictEqual([])
  })

  it('paints every mark the drawings carry, so none reaches a page unstyled', () => {
    const names = declared()
    expect([...carried()].filter(mark => !names.has(mark)).toSorted()).toStrictEqual([])
  })
})

describe('the beam', () => {
  const spec = { nadir: 40, reach: 120 }
  const ends = (limit?: number): number[][] => marks.swaths(500, 76, spec, water, limit)
    .map(({ edge }) => [edge[0]![0], edge.at(-1)![0]])

  it('opens a pair of swaths with the gap at nadir between them', () => {
    expect(ends()).toStrictEqual([[340, 460], [540, 660]])
  })

  it('stops the near swath at a shore that cuts it short', () => {
    expect(ends(600)).toStrictEqual([[340, 460], [540, 600]])
  })

  it.each([60, 160])('leaves a craft at %s from the same drop below it', rise => {
    const wedges = elementsIn(marks.swath([500, rise], water, spec).join(''))
      .filter(({ node }) => classesOf(node).includes('tr-swath'))
      .map(({ node }) => attributeOf(node, 'd'))
    expect(wedges).toStrictEqual(marks.swaths(500, rise + marks.CROWN, spec, water).map(({ wedge }) => wedge))
  })
})

describe('the key', () => {
  it('draws the unknown’s swatch from the very dimension the drawings carry', () => {
    expect(marks.key('solve')).toContain(marks.dimension({ from: 31, known: false, to: 1, x: 15 }).join(''))
  })

  it.each([
    { length: 'h', swatch: 'above' },
    { length: 'd', swatch: 'below' }
  ] as const)('sets the $swatch swatch in the tone of $length', ({ length, swatch }) => {
    expect(carrying(elementsIn(marks.key(swatch)), 'class', paint.tone(length)).node.tag).toBe('g')
  })

  it('sets the place swatch’s pin at the radius the strip draws its own', () => {
    const pin = carrying(elementsIn(marks.key('place')), 'class', 'tr-pin').node
    expect(attributeOf(pin, 'r')).toBe(String(STRIP.pin))
  })
})
