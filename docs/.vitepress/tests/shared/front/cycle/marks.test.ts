import { describe, expect, it } from 'vitest'

import { CHART }    from '../../../../lib/shared/drawing/schemas.ts'
import { fixed }    from '../../../../lib/shared/drawing/svg.ts'
import * as marks   from '../../../../lib/shared/front/cycle/marks.ts'
import { Network }  from '../../../../lib/shared/front/cycle/network.ts'
import { SETTLING } from '../../../../lib/shared/front/cycle/schemas.ts'
import * as gauges  from '../../../../lib/shared/gauges/map/stations.ts'
import * as markup  from '../../../common/harness/markup.ts'

const NETWORK = new Network()

/**
 * How far down the arrow's tip stands, the first corner it draws.
 */
const tip = (north: boolean): number | undefined => {
  const [arrow] = markup.partsOf(markup.elementsIn(marks.arrow(north)), 'tm-cycle-arrow')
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
    const [seat] = markup.partsOf(drawn, 'tm-pin-seat')
    expect([markup.attributeOf(seat!, 'r'), markup.partsOf(drawn, 'tr-gauge-anchor').length,
      markup.nested(seated, 'tm-cycle-held', 'tr-gauge-anchor')])
      .toStrictEqual([fixed(4 * CHART.pin.seat / CHART.pin.mark, 1), 1, true])
  })
})

describe('the card’s glyphs', () => {
  it.each([0, 1, 4])('rings a place’s dot %i times', count => {
    expect(markup.partsOf(markup.elementsIn(marks.ringsGlyph('anchor', count)), 'tr-pass-ring')).toHaveLength(count)
  })

  it('draws the ring that has just landed heavier, and only that one', () => {
    const rings = markup.partsOf(markup.elementsIn(marks.ringsGlyph('target', 3, true)), 'tr-pass-ring')
    expect(rings.map(ring => markup.classesOf(ring).includes('tm-cycle-fresh'))).toStrictEqual([false, false, true])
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

describe('the strip and the ticks', () => {
  const cells = [{ anchor: true, on: true }, { anchor: false, on: false }]

  it('keeps a slot for every place, lights each place reached, dots each anchor, and rules each slot left over', () => {
    const held = markup.elementsIn(marks.strip(cells, NETWORK.slots))
    expect(markup.partsOf(held, 'tm-cycle-cell').map(cell => markup.classesOf(cell).includes('tm-cycle-on')))
      .toStrictEqual([true, false])
    expect(markup.partsOf(held, 'tm-cycle-anchor')).toHaveLength(1)
    expect(markup.partsOf(held, 'tm-cycle-spare')).toHaveLength(NETWORK.slots - cells.length)
  })

  it('stands a tick for every ring, gathered by pass, taller the more it is lit', () => {
    const lit  = NETWORK.ringed.map((_, at) => Number(at === 0))
    const held = markup.partsOf(markup.elementsIn(marks.ticks(lit, NETWORK.flights)), 'tm-cycle-tick')
    const xs   = held.map(tick => Number(markup.attributeOf(tick, 'x')))
    expect(held).toHaveLength(NETWORK.ringed.length)
    expect(held.map(tick => markup.classesOf(tick).includes('tm-cycle-on'))).toStrictEqual(lit.map(Boolean))
    expect(xs.at(-1)! + Number(markup.attributeOf(held.at(-1)!, 'width'))).toBeLessThanOrEqual(SETTLING.card.ticks)
  })

  it.each(NETWORK.flights.map((flight, passes) => ({
    before : NETWORK.flights.slice(0, passes).flatMap(one => one.covers).length,
    number : flight.number,
    passes : passes
  })))('opens pass $number’s ticks $passes gaps along, one per pass before it', ({ before, passes }) => {
    const { gap, ticks } = SETTLING.card
    const step           = (ticks - gap * (NETWORK.flights.length - 1)) / NETWORK.ringed.length
    const held           = markup.elementsIn(marks.ticks(NETWORK.ringed.map(() => 0), NETWORK.flights))
    const [x]            = markup.placed(markup.partsOf(held, 'tm-cycle-tick')[before]!, 'x')
    expect(x).toBe(Number(fixed(before * step + passes * gap, 2)))
  })

  it.each([
    { level: 0.3, on: false },
    { level: SETTLING.card.settled, on: true }
  ])('marks a tick lit at $level as lit only past half: $on', ({ level, on }) => {
    const held = markup.elementsIn(marks.ticks(NETWORK.ringed.map(() => level), NETWORK.flights))
    expect(markup.classesOf(markup.partsOf(held, 'tm-cycle-tick')[0]!).includes('tm-cycle-on')).toBe(on)
  })
})
