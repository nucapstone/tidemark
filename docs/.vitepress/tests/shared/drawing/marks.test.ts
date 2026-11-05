import { describe, expect, it } from 'vitest'

import { coastChart }        from '../../../lib/shared/gauges/map/coast.ts'
import { heroStrip }         from '../../../lib/shared/front/strip/hero.ts'
import * as marks            from '../../../lib/shared/drawing/marks.ts'
import * as paint            from '../../../lib/shared/drawing/paint.ts'
import { STRIP }             from '../../../lib/shared/front/strip/schemas.ts'
import { READINGS }          from '../../../theme/shared/readings.ts'
import { COMMITTED, THEMED } from '../../common/drawing/drawn.ts'
import * as markup           from '../../common/harness/markup.ts'
import { FRAMES }            from '../../common/reel/frames.ts'

/**
 * Every mark anything on the site actually draws, which is each committed
 * figure on its own paper, the strip beneath the splash, the chart of the
 * network, each frame of the cycle in flight, each swatch the strip's key sets
 * beside its words, and the swatches of the survey's band, its benchmark, and
 * the gauge the cadence starts from, which the panels, the inputs, and the
 * cadence set beside theirs.
 */
const CARRIED = new Set([
  ...Object.values(COMMITTED).map(({ file }) => file),
  heroStrip(),
  coastChart(),
  ...FRAMES.flatMap(frame => frame.marks),
  ...READINGS.map(reading => marks.key(reading.mark)),
  ...(['band', 'bench', 'gauge'] as const).map(marks.key)
].flatMap(drawn => Array.from(markup.marksIn(drawn))).filter(name => name.startsWith('tr-')))
/**
 * The two classes the sheet names that hold its tokens rather than painting a
 * mark, since `.dark .tr` is where every custom property is set and neither
 * half of it is a mark.
 */
const TOKENED  = new Set(['dark', 'tr'])
const DECLARED = new Set([...THEMED.classes].filter(name => !TOKENED.has(name)))

const water = (): number => 300

describe('the marks the sheet declares', () => {
  // The sheet writes a rule for every mark it declares, so what can fail is whether anything draws one.
  it('declares no mark that nothing on the site draws', () => {
    expect([...DECLARED].filter(mark => !CARRIED.has(mark)).toSorted()).toStrictEqual([])
  })

  it('paints every mark the drawings carry, so none reaches a page unstyled', () => {
    expect([...CARRIED].filter(mark => !DECLARED.has(mark)).toSorted()).toStrictEqual([])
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
    const drawn  = markup.elementsIn(marks.swath([500, rise], water, spec).join(''))
    const wedges = markup.partsOf(drawn, 'tr-swath').map(node => markup.attributeOf(node, 'd'))
    expect(wedges).toStrictEqual(marks.swaths(500, rise + marks.CROWN, spec, water).map(({ wedge }) => wedge))
  })
})

describe('the key', () => {
  it('draws the unknown’s swatch from the very dimension the drawings carry', () => {
    expect(marks.key('z')).toContain(marks.dimension({ from: 31, known: false, to: 1, x: 15 }).join(''))
  })

  it.each(['h', 'd'] as const)('sets the %s swatch in the tone of its own length', length => {
    const swatch = markup.carrying(markup.elementsIn(marks.key(length)), 'class', paint.tone(length))
    expect(swatch.node.tag).toBe('g')
  })

  it('sets the place swatch’s pin at the radius the strip draws its own', () => {
    const pin = markup.carrying(markup.elementsIn(marks.key('place')), 'class', 'tr-pin').node
    expect(markup.attributeOf(pin, 'r')).toBe(String(STRIP.pin))
  })
})

describe('the numbered disc', () => {
  it('sets its number on the middle of its disc, over a halo that parts it from what it stands on', () => {
    const drawn               = marks.face(3, [40, 60], 16, 20)
    const [halo, disc, digit] = markup.elementsIn(drawn.join('')).map(one => one.node)
    const circles             = [halo!, disc!]
    expect(circles.map(circle => markup.attributeOf(circle, 'class')))
      .toStrictEqual([paint.of('halo'), paint.of('disc')])
    expect(circles.map(circle => markup.placed(circle, 'cx', 'cy', 'r')))
      .toStrictEqual([[40, 60, 20], [40, 60, 16]])
    expect(markup.placed(digit!, 'x', 'y')).toStrictEqual([40, 60])
    expect(drawn.at(-1)).toContain('>3</text>')
  })
})
