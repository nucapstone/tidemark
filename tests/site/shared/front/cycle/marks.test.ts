import { fixed, percent }       from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { CHART }                  from '../../../../../docs/.vitepress/lib/shared/drawing/schemas.ts'
import * as marks                 from '../../../../../docs/.vitepress/lib/shared/front/cycle/marks.ts'
import { Network }                from '../../../../../docs/.vitepress/lib/shared/front/cycle/network.ts'
import type { Cell }              from '../../../../../docs/.vitepress/lib/shared/front/cycle/said.ts'
import { SETTLING }               from '../../../../../docs/.vitepress/lib/shared/front/cycle/schemas.ts'
import * as gauges                from '../../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'
import { drawnStrip, drawnTicks } from '../../../common/front/drawn.ts'
import * as markup                from '../../../common/harness/markup.ts'

const NETWORK = new Network()

/**
 * How far down the arrow's tip stands, the first corner it draws.
 */
const tip = (north: boolean): number | undefined => {
  const [arrow] = markup.partsOf(markup.elementsIn(marks.arrow(north)), 'tr-cycle-arrow')
  return markup.numbersOf(markup.attributeOf(arrow!, 'd'))[1]
}

/**
 * The one element a mark's markup draws.
 */
const only = (drawn: string) => markup.elementsIn(drawn)[0]!.node

/**
 * Whether the dot a gauge of `mark` takes is drawn dashed.
 */
const dashed = (mark: gauges.Mark): boolean =>
  markup.attributeOf(only(marks.dot(mark, [0, 0], 3)), 'stroke-dasharray') !== undefined

describe('a place’s dot', () => {
  it.each(gauges.KEY.map(one => one.mark))('paints a %s in its own mark, its stroke a share of its radius', kind => {
    const dot = only(marks.dot(kind, [10, 20], 4))
    expect([markup.attributeOf(dot, 'class'), markup.attributeOf(dot, 'stroke-width')])
      .toStrictEqual([`tr-gauge-${kind}`, String(4 * SETTLING.marks.stroke)])
  })

  it('dashes a retired gauge’s dot, and no other', () => {
    expect(gauges.KEY.map(one => dashed(one.mark)))
      .toStrictEqual(gauges.KEY.map(one => one.mark === 'retired'))
  })

  it('keeps the attributes it is given but its class', () => {
    const dot = only(marks.dot('target', [0, 0], 3, { 'class': 'ignored', 'data-station': 'here' }))
    expect([markup.attributeOf(dot, 'class'), markup.attributeOf(dot, 'data-station')])
      .toStrictEqual(['tr-gauge-target', 'here'])
  })
})

describe('a place’s dot on its seat', () => {
  it('stands the dot on a seat as much wider than it as the gauge map’s seat is than its mark', () => {
    const seated = marks.seated([10, 20], marks.dot('anchor', [10, 20], 4), 4)
    const drawn  = markup.elementsIn(seated)
    const [seat] = markup.partsOf(drawn, 'tr-cycle-seat')
    expect([markup.attributeOf(seat!, 'r'), markup.partsOf(drawn, 'tr-gauge-anchor').length,
      markup.nested(seated, 'tr-cycle-held', 'tr-gauge-anchor')])
      .toStrictEqual([fixed(4 * CHART.pin.seat / CHART.pin.mark, 1), 1, true])
  })
})

describe('the card’s glyphs', () => {
  it.each([0, 1, 4])('rings a place’s dot %i times', count => {
    expect(markup.partsOf(markup.elementsIn(marks.ringsGlyph('anchor', count)), 'tr-pass-ring')).toHaveLength(count)
  })

  it('draws only the outermost ring, the one just landed, in its heavier mark', () => {
    const glyph   = markup.elementsIn(marks.ringsGlyph('target', 3, true))
    const [fresh] = markup.partsOf(glyph, 'tr-cycle-fresh')
    expect([markup.partsOf(glyph, 'tr-pass-ring').length, markup.attributeOf(fresh!, 'r')]).toStrictEqual([2, '10.2'])
  })

  it('points the arrow up for a pass flying north and down for one flying south', () => {
    expect([tip(true), tip(false)]).toStrictEqual([1.5, 10.5])
  })
})

describe('the key’s marks', () => {
  it('names an anchor and a target as the catalog’s key does, then the rings, the gap, and the pass', () => {
    expect(marks.KEY.map(one => one.name))
      .toStrictEqual(['Anchor', 'Target', 'Ring per pass', 'In the gap of every pass', 'Pass reaching a gauge'])
  })

  it('draws each mark at the size a key sets it', () => {
    expect(new Set(marks.KEY.map(one => markup.attributeOf(only(one.mark), 'viewBox'))))
      .toStrictEqual(new Set(['0 0 18 18']))
  })
})

/**
 * The line reaching across the strip of `cells` in four slots.
 */
const reached = (cells: readonly Cell[]) =>
  markup.partsOf(markup.elementsIn(drawnStrip(marks.stripped(cells, 4, 'a-strip'))), 'tr-cycle-reach')

describe('the strip', () => {
  const { dot, glow, reach, settled } = SETTLING.card
  const cells                         = [
    { anchor: true, lit: 1 },
    { anchor: false, lit: settled },
    { anchor: false, lit: 0 }
  ]

  it('dots every place on one rail, fills each anchor, and grows each dot as its ring lights it', () => {
    const held = markup.elementsIn(drawnStrip(marks.stripped(cells, NETWORK.slots, 'a-strip')))
    expect(markup.partsOf(held, 'tr-cycle-cell').map(one =>
      [markup.attributeOf(one, 'data-anchor') !== undefined, Number(markup.attributeOf(one, 'r'))]))
      .toStrictEqual(cells.map(cell =>
        [cell.anchor, Number(fixed(dot * (glow.least + (glow.most - glow.least) * cell.lit), 2))]))
    expect(markup.partsOf(held, 'tr-cycle-rail')).toHaveLength(1)
  })

  it.each([
    { freshest: 1, ink: reach.most },
    { freshest: settled, ink: reach.least }
  ])('reaches from the first place to the last one lit, inked at $ink while its freshest ring stands at $freshest',
    ({ freshest, ink }) => {
      const [line] = reached([{ anchor: true, lit: freshest }, { anchor: false, lit: settled }, cells[2]!])
      expect([markup.attributeOf(line!, 'x1'), markup.attributeOf(line!, 'x2'), markup.attributeOf(line!, 'stroke-opacity')])
        .toStrictEqual(['12.5%', '37.5%', String(ink)])
    })

  it('draws no reach before any place is lit', () => {
    expect(reached([{ anchor: true, lit: 0 }, { anchor: false, lit: 0 }])).toHaveLength(0)
  })
})

describe('the ticks', () => {
  const { gap, inked, stem, ticks: height } = SETTLING.card

  it.each([
    { ink: inked.least, level: 0, rise: stem.least },
    { ink: inked.most, level: 1, rise: stem.most }
  ])('stands a tick lit at $level $rise of the way up, inked at $ink', ({ ink, level, rise }) => {
    const held = markup.elementsIn(drawnTicks(marks.ticked(NETWORK.ringed.map(() => level), NETWORK.flights)))
    const tick = markup.partsOf(held, 'tr-cycle-tick')
    expect(tick).toHaveLength(NETWORK.ringed.length)
    expect(markup.placed(tick[0]!, 'y1', 'y2', 'stroke-opacity'))
      .toStrictEqual([Number(fixed(height * (1 - rise), 2)), height, ink])
  })

  it.each(NETWORK.flights.map((flight, passes) => ({
    before : NETWORK.flights.slice(0, passes).flatMap(one => one.covers).length,
    number : flight.number,
    passes : passes
  })))('opens pass $number’s ticks $passes gaps along, one per pass before it', ({ before, passes }) => {
    const step = (1 - gap * (NETWORK.flights.length - 1)) / NETWORK.ringed.length
    const held = markup.elementsIn(drawnTicks(marks.ticked(NETWORK.ringed.map(() => 0), NETWORK.flights)))
    expect(markup.attributeOf(markup.partsOf(held, 'tr-cycle-tick')[before]!, 'x1'))
      .toBe(percent(before * step + passes * gap + step / 2))
  })
})
