import { fixed }                from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Cycle }                           from '../../../../../docs/.vitepress/lib/shared/front/cycle/cycle.ts'
import { Frame }                           from '../../../../../docs/.vitepress/lib/shared/front/cycle/frame.ts'
import { Layout }                          from '../../../../../docs/.vitepress/lib/shared/front/cycle/layout.ts'
import { Ruler }                           from '../../../../../docs/.vitepress/lib/shared/front/cycle/ruler.ts'
import * as schemas                        from '../../../../../docs/.vitepress/lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NAMES, NETWORK, flownAt } from '../../../common/front/cycle.ts'
import * as markup                         from '../../../common/harness/markup.ts'

const RULER                         = new Ruler(NETWORK, 640)
const FIRST                         = NETWORK.flights[0]!
const POINTED                       = NETWORK.most[0]!
const { carry, leave } = schemas.SETTLING.rings
const { draw }         = schemas.SETTLING.trace
/**
 * The first ring the cycle lands, on a place no earlier ring has reached.
 */
const RING = new Cycle(NETWORK, 0).rings.toSorted((one, other) => one.landing - other.landing)[0]!
/**
 * The cycle's settings where its close carries every ring off at once.
 */
const AT_ONCE = { ...schemas.SETTLING, rings: { ...schemas.SETTLING.rings, stagger: 0 } }

/**
 * Every element one of a frame's layers draws, with the class and the
 * attribute a test reads off it.
 */
const drawn = (layer: string, named: string): string[] =>
  markup.elementsIn(layer).map(({ node }) => markup.attributeOf(node, named) ?? '')

/**
 * Each mark a layer draws, as the place it marks beside the ink it takes.
 */
const inked = (layer: string): (string | undefined)[][] => markup.elementsIn(layer)
  .map(({ node }) => [markup.attributeOf(node, 'data-station'), markup.attributeOf(node, 'opacity')])

/**
 * The ink of each mark in a layer that names the place it stands for.
 */
const stationed = (layer: string): (string | undefined)[][] =>
  inked(layer).filter(([station]) => station !== undefined)

const framed = (moment: ConstructorParameters<typeof Frame>[2] = {}) => new Frame(NETWORK, LAYOUT, moment)

/**
 * The radius and the opacity of the first ring to land, in a frame drawn `time`
 * days into the cycle.
 */
const ringReadings = (time: number): number[] => {
  const held = markup.elementsIn(framed({ cycle: new Cycle(NETWORK, time) }).rings)
  const ring = markup.carrying(held, 'data-station', RING.place.station).node
  return ['r', 'stroke-opacity'].map(name => Number(markup.attributeOf(ring, name)))
}

describe('the frame while nothing moves', () => {
  const frame = framed()

  it('draws every place’s dot, a halo around each in the gap, and every ring settled at its own radius', () => {
    expect(drawn(frame.dots, 'data-station')).toStrictEqual(NETWORK.places.map(place => place.station))
    expect(drawn(frame.gaps, 'data-station')).toStrictEqual(NETWORK.gapped.map(place => place.station))
    expect(drawn(frame.rings, 'r').toSorted()).toStrictEqual(new Cycle(NETWORK, 0, 0).rings
      .map(ring => String(Number(LAYOUT.ring(ring.order).toFixed(1)))).toSorted())
  })

  it('draws no swaths and no craft', () => {
    expect([frame.swaths(NAMES), frame.ruled(RULER).includes('tr-cycle-craft')]).toStrictEqual(['', false])
  })
})

describe('the frame for a place pointed at', () => {
  it('keeps the place’s marks at full ink and sets every other back', () => {
    const frame = framed({ cycle: new Cycle(NETWORK, FIRST.day), pointed: POINTED })
    expect(inked(frame.dots).filter(([, opacity]) => opacity === undefined))
      .toStrictEqual([[POINTED.station, undefined]])
    const others = inked(frame.rings).filter(([station]) => station !== POINTED.station)
    expect(new Set(others.map(([, opacity]) => opacity))).toStrictEqual(new Set(['var(--tm-opacity-22)']))
  })

  it('draws every ring settled, holding the cycle it was running, and says what the card says of the place', () => {
    const frame = framed({ cycle: new Cycle(NETWORK, FIRST.day), pointed: POINTED })
    expect(markup.elementsIn(frame.rings)).toHaveLength(NETWORK.ringed.length)
    expect([frame.said.words.band, frame.swaths(NAMES)]).toStrictEqual(['Pointed at', ''])
  })
})

describe('the frame for a place the keyboard’s focus holds', () => {
  it('seats that place’s dot alone, and sets every other back as pointing does', () => {
    const { dots } = framed({ focused: true, pointed: POINTED })
    const seated   = markup.marked(markup.elementsIn(dots), 'tr-cycle-held')
    expect([seated.length, markup.nested(dots, 'tr-cycle-held', 'tr-cycle-seat')]).toStrictEqual([1, true])
    expect(stationed(dots)).toStrictEqual(stationed(framed({ pointed: POINTED }).dots))
  })

  it('seats nothing where a pointer, not the focus, holds the place', () => {
    expect(framed({ pointed: POINTED }).dots).not.toContain('tr-cycle-held')
  })
})

describe('a ring as the cycle runs', () => {
  it.each([
    { after: draw - 0.01, stands: false },
    { after: draw + 0.01, stands: true }
  ])('stands a ring $after days past its landing only once its line has closed it: $stands', ({ after, stands }) => {
    expect(flownAt(RING.landing + after).standing.map(({ ring }) => ring.place).includes(RING.place)).toBe(stands)
  })

  it('stands a ring at its own radius and full ink, with no drift, once its line has closed it', () => {
    expect(ringReadings(RING.landing + draw + 0.01)).toStrictEqual([Number(fixed(LAYOUT.ring(RING.order), 2)), 1])
  })

  it('carries a settled ring out past its own radius halfway through the close', () => {
    const cycle  = new Cycle(NETWORK, NETWORK.length - leave / 2, 1, AT_ONCE)
    const [ring] = markup.elementsIn(new Frame(NETWORK, LAYOUT, { cycle }, AT_ONCE).rings)
    expect(Number(markup.attributeOf(ring!.node, 'r'))).toBeCloseTo(LAYOUT.ring(0) * (1 + carry / 2), 0)
  })

  it('draws no ring before it lands, and carries every ring off as the cycle closes', () => {
    expect(framed({ cycle: new Cycle(NETWORK, RING.landing - 0.01) }).rings).toBe('')
    expect(framed({ cycle: new Cycle(NETWORK, NETWORK.length - 1e-6, 0) }).rings).toBe('')
  })
})

describe('what the craft draws', () => {
  it('draws the half swaths as a pass flies, none on the still frame', () => {
    const [paint] = markup.elementsIn(flownAt(FIRST.day).swaths(NAMES))
    expect([markup.attributeOf(paint!.node, 'class'), framed().swaths(NAMES)])
      .toStrictEqual(['tr-cycle-swath', ''])
  })
})

describe('reaching a place on the frame', () => {
  it('reaches as far on the plate as the pixels it is given span at the layout’s scale', () => {
    const at    = NETWORK.plate.at(POINTED)
    const twice = new Frame(NETWORK, new Layout(NETWORK.plate, { scale: 0.5, size: [320, 200] }))
    expect([framed().reached([at[0] + 6, at[1]], 5), twice.reached([at[0] + 6, at[1]], 5)])
      .toStrictEqual([undefined, POINTED])
  })
})
