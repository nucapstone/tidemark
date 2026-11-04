import { fmt, polygon }         from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { SETTLES }        from '../../../../lib/shared/front/aloft/aloft.ts'
import { Ground }         from '../../../../lib/shared/front/aloft/ground.ts'
import { LAYING, Lit }    from '../../../../lib/shared/front/aloft/lit.ts'
import { PLAYHEADS }      from '../../../../lib/shared/front/aloft/playheads.ts'
import { Cycle }          from '../../../../lib/shared/front/cycle/cycle.ts'
import * as schemas       from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NAMES, NETWORK, QUIET, WAYS, lightingAt, passOf, swathsAt } from '../../../common/front/cycle.ts'
import * as markup        from '../../../common/harness/markup.ts'

const { base: BASE }   = PLAYHEADS
const { lead, spread } = schemas.SETTLING.fan
const WIDEST           = NETWORK.widest
const FIRST            = NETWORK.flights[0]!
const [ENTER, LEAVE]   = Ground.of(WIDEST, NETWORK.plate).shown(LAYOUT.shown)
const MIDDLE           = (ENTER + LEAVE) / 2

/**
 * The day `flight`'s front stands `at` along its track, crossing the plate's
 * own height from the fan's lead before the pass flies to its spread after.
 */
function reaching(at: number, flight = WIDEST): number {
  const { crossing: [enter, leave] } = Ground.of(flight, NETWORK.plate)
  return flight.day - lead + (at - enter) * (lead + spread) / (leave - enter)
}

/**
 * The day `flight`'s soft rise has crossed the part of the plate shown, when
 * its light begins to ease out.
 */
const crossed = (flight = WIDEST): number =>
  reaching(Ground.of(flight, NETWORK.plate).shown(LAYOUT.shown)[1] + LAYING.soft, flight)

/**
 * How `flight`'s half swaths stand unrolled `time` days into lap `lap`.
 */
const laidAt = (time: number, flight = WIDEST, lap = 1) =>
  BASE.laid(flight, lightingAt(time, BASE, lap))

/**
 * Where the widest pass's half swaths stand unrolled `time` days into the
 * cycle, and at what share of their light, or nothing where none stands lit.
 */
function standing(time: number): { from: number, share: number, to: string } | undefined {
  const laid = laidAt(time)
  return laid ? { from: laid.from, share: laid.share, to: laid.to.toFixed(6) } : undefined
}

/**
 * The shape of the widest pass's light the take lays `time` days into the
 * cycle.
 */
const lightAt = (time: number): markup.Held =>
  passOf(swathsAt(BASE, time), WIDEST).find(({ node }) => node.tag === 'path')!

/**
 * Each stop of the gradient lighting the widest pass's swath at its day, as
 * its offset and its opacity.
 */
const stops = (): number[][] => {
  const held     = markup.elementsIn(swathsAt(BASE, WIDEST.day))
  const gradient = markup.carrying(held, 'id', `${NAMES.shore}-${WIDEST.number}`)
  return held.filter(({ above }) => above.includes(gradient.node))
    .map(({ node }) => ['offset', 'stop-opacity'].map(named => markup.attributeOf(node, named)))
    .map(read => read.map(value => markup.numbersOf(value)[0]!))
}

describe('when a pass’s rings land beneath the light', () => {
  it.each(WAYS)('lands each of the %s pass’s rings as the front crosses its foot', (_, flight) => {
    const ground = Ground.of(flight, NETWORK.plate)
    const apart  = flight.covers.map(station => {
      const landing = BASE.landing(NETWORK, flight, station, schemas.headed(BASE))
      return Math.abs(laidAt(landing, flight)!.front - ground.foot(NETWORK.plate.at(NETWORK.place(station))))
    })
    expect(Math.max(...apart)).toBeLessThan(1e-6)
  })

  it('times the cycle’s rings by the take, in place of their even spread', () => {
    const spec    = schemas.headed(BASE)
    const landing = new Cycle(NETWORK, 0, 1, spec).rings.filter(ring => ring.number === WIDEST.number)
    expect(landing.map(ring => ring.landing))
      .toStrictEqual(WIDEST.covers.map(station => BASE.landing(NETWORK, WIDEST, station, spec)))
  })

  it('settles each ring in gently as the front crosses it, drifting in less and wavering none', () => {
    const { rings } = schemas.headed(BASE)
    expect([rings.drift < schemas.SETTLING.rings.drift, rings.waver, rings.stagger, rings.leave])
      .toStrictEqual([true, 0, SETTLES.rings.stagger, schemas.SETTLING.rings.leave])
  })
})

describe('a pass’s half swaths as they unroll', () => {
  it.each([
    ['nothing before the front reaches the part shown', reaching(ENTER) - 0.01, undefined],
    ['from where they enter the part shown to the front', reaching(MIDDLE),
      { from: ENTER, share: 1, to: MIDDLE.toFixed(6) }],
    ['the whole part shown at their full light once the front has crossed it', crossed(),
      { from: ENTER, share: 1, to: LEAVE.toFixed(6) }]
  ])('lays %s', (_, time, stands) => {
    expect(standing(time)).toStrictEqual(stands)
  })

  it('eases the light out over the fade where the next pass flies a day after, and lays nothing then',
    () => {
      const eased  = crossed(FIRST)
      const shares = [0.5, 0.99, 1.01].map(share => laidAt(eased + share * LAYING.fade, FIRST)?.share)
      expect([shares[0]! > 0, shares[0]! < 1, shares[1]! < 0.01, shares[2]])
        .toStrictEqual([true, true, true, undefined])
    })

  it('reaches none at the take’s least of a pass’s light, which the widget sets to none', () => {
    const time  = crossed(FIRST) + 0.8 * LAYING.fade
    const share = laidAt(time, FIRST)!.share
    const dim   = new Lit({ ...LAYING, least: share + 0.01 })
    expect([LAYING.least, share > 0, dim.laid(FIRST, lightingAt(time, dim))])
      .toStrictEqual([0, true, undefined])
  })

  it('lingers through the longest stretch where no pass flies, easing out until the next pass rises', () => {
    const before = NETWORK.flights.findLast(flight => flight.day < QUIET)!
    const share  = laidAt(QUIET, before)?.share
    expect([share! > 0, share! < 1, laidAt(QUIET, FIRST)]).toStrictEqual([true, true, undefined])
  })

  it('lays the cycle’s last pass on into the next lap only once a lap before has drawn it', () => {
    const last = NETWORK.flights.at(-1)!
    expect([laidAt(0.01, last, 2)?.flight, laidAt(0.01, last, 1)]).toStrictEqual([last, undefined])
  })

  it('lays the cycle’s first pass in the close of the lap before, so it never starts partway', () => {
    const [enters] = Ground.of(FIRST, NETWORK.plate).shown(LAYOUT.shown)
    const early    = reaching(enters, FIRST)
    expect([early < 0, laidAt(NETWORK.length + early + 0.01, FIRST)?.from]).toStrictEqual([true, enters])
  })

  it('draws nothing on the opening lap, not even the mask', () => {
    expect(swathsAt(BASE, WIDEST.day, 0)).toBe('')
  })
})

describe('the light along the track', () => {
  it('fills the stretch laid, as one shape under one group lighting every pass alike', () => {
    const time  = reaching(MIDDLE)
    const laid  = laidAt(time)!
    const held  = markup.elementsIn(swathsAt(BASE, time))
    expect([markup.partsOf(held, 'tm-cycle-glow').length, markup.attributeOf(lightAt(time).node, 'd')])
      .toStrictEqual([1, polygon(laid.ground.outline(laid.from, laid.to))])
  })

  it('rises through a mask behind the front while its soft stretch stands inside the half swaths', () => {
    const rising = `url(#${NAMES.shore}-front-${WIDEST.number})`
    expect([reaching(MIDDLE), crossed() + 0.001].map(time => markup.attributeOf(lightAt(time).node, 'mask')))
      .toStrictEqual([rising, undefined])
  })
})

describe('the light across a half swath', () => {
  it.each([
    ['nothing at the inner edge', 0, 0],
    ['nothing at the outer edge', 1, 0]
  ])('stands at %s', (_, across, lit) => {
    expect(BASE.lit(across)).toBe(lit)
  })

  it('stands fullest just past the inner edge, falling off toward the outer edge', () => {
    const lit = [LAYING.inner, 0.4, 0.7].map(across => BASE.lit(across))
    expect(lit).toStrictEqual(lit.toSorted((one, other) => other - one))
  })

  it('stops the gradient dark at both outer edges and at both inner edges, across the gap at nadir', () => {
    const dark = stops().filter(([, opacity]) => opacity === 0).map(([offset]) => offset!)
    expect([dark.length, dark[0], dark[1]! < 50, dark[2]! > 50, dark[3]])
      .toStrictEqual([4, 0, true, true, 100])
  })

  it('stands the gradient at the middle of the stretch shown, however far the front has run', () => {
    const [[, left], [, right]] = Ground.of(WIDEST, NETWORK.plate).across(MIDDLE)
    const axes                  = [WIDEST.day, WIDEST.day + spread / 2].map(time => {
      const held     = markup.elementsIn(swathsAt(BASE, time))
      const gradient = markup.carrying(held, 'id', `${NAMES.shore}-${WIDEST.number}`)
      return ['x1', 'y1', 'x2', 'y2'].map(named => markup.attributeOf(gradient.node, named))
    })
    const axis = [...left, ...right].map(at => fmt(at))
    expect(axes).toStrictEqual([axis, axis])
  })
})

describe('the water the light falls on', () => {
  it('keeps the light off the land and fades it toward every edge, through a mask named for the shore',
    () => {
      const held   = markup.elementsIn(swathsAt(BASE, WIDEST.day))
      const glow   = markup.partOf(held, 'tm-cycle-glow')
      const inside = held.filter(({ above }) => above.some(node =>
        markup.attributeOf(node, 'id') === `${NAMES.shore}-sea`))
      const cover  = inside.find(({ node }) => node.tag === 'use')!
      expect([
        markup.attributeOf(glow, 'mask'),
        inside.filter(({ node }) => node.tag === 'rect').map(({ node }) => markup.attributeOf(node, 'fill')),
        markup.attributeOf(cover.node, 'href'),
        markup.attributeOf(cover.node, 'fill')
      ]).toStrictEqual([
        `url(#${NAMES.shore}-sea)`,
        [`url(#${NAMES.shore}-sea-down)`, `url(#${NAMES.shore}-sea-across)`],
        `#${NAMES.shore}`,
        '#000'
      ])
    })
})
