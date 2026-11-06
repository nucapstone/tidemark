import { fixed, fmt, polygon }  from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Ground }        from '../../../../lib/shared/front/aloft/ground.ts'
import { LAYING, Light } from '../../../../lib/shared/front/aloft/light.ts'
import { Cycle }         from '../../../../lib/shared/front/cycle/cycle.ts'
import type { Flight }   from '../../../../lib/shared/front/cycle/flight.ts'
import { Layout }        from '../../../../lib/shared/front/cycle/layout.ts'
import * as schemas      from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, LIGHT, NAMES, NETWORK, QUIET, WAYS, lightingAt, passOf, swathsAt } from '../../../common/front/cycle.ts'
import * as markup       from '../../../common/harness/markup.ts'

const { flights, length }    = NETWORK
const { lead, spread }       = schemas.SETTLING.front
const WIDEST                 = NETWORK.widest
const [FIRST, SECOND, THIRD] = flights as [Flight, Flight, Flight]
const [ENTER, LEAVE]         = Ground.of(WIDEST, NETWORK.plate).shown(LAYOUT.shown)
const MIDDLE                 = (ENTER + LEAVE) / 2
/**
 * When a pass's light begins to ease out, after its pass flies, and when the
 * light of the pass after rises, before that pass flies, each in days.
 */
const BEGINS = 0.5
const RISES  = 1

/**
 * The day `flight`'s front stands `at` along its track, crossing the plate's
 * own height from the front's lead before the pass flies to its spread after.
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
const laidAt = (time: number, flight = WIDEST, lap = 1) => LIGHT.laid(flight, lightingAt(time, lap))

/**
 * Where the widest pass's half swaths stand unrolled `time` days into the
 * cycle, at what share of their light, and across what share of the part
 * shown, or nothing where none stands lit.
 */
function standing(time: number): { from: number, share: number, to: string, unrolled: string } | undefined {
  const laid = laidAt(time)
  return laid
    ? { from: laid.from, share: laid.share, to: laid.to.toFixed(6), unrolled: laid.unrolled.toFixed(6) }
    : undefined
}

/**
 * The group `flight`'s light stands in `time` days into the cycle.
 */
const groupOf = (time: number, flight: Flight): markup.Held['node'] =>
  markup.carrying(markup.elementsIn(swathsAt(time)), 'data-pass', String(flight.number)).node

/**
 * The shape of the widest pass's light laid `time` days into the cycle.
 */
const lightAt = (time: number): markup.Held =>
  passOf(swathsAt(time), WIDEST).find(({ node }) => node.tag === 'path')!

/**
 * Each stop of the gradient lighting the widest pass's swath at its day, as its
 * offset and its opacity.
 */
const stops = (): number[][] => {
  const held     = markup.elementsIn(swathsAt(WIDEST.day))
  const gradient = markup.carrying(held, 'id', `${NAMES.shore}-${WIDEST.number}`)
  return held.filter(({ above }) => above.includes(gradient.node))
    .map(({ node }) => ['offset', 'stop-opacity'].map(named => markup.attributeOf(node, named)))
    .map(read => read.map(value => markup.numbersOf(value)[0]!))
}

describe('the groups the light stands in', () => {
  it('gathers the passes under the swaths’ paint, and draws nothing where none stands lit', () => {
    const [paint] = markup.elementsIn(swathsAt(WIDEST.day))
    expect([markup.attributeOf(paint!.node, 'class'), swathsAt(WIDEST.day, 0)])
      .toStrictEqual(['tr-cycle-swath', ''])
  })

  it('stands a pass at its full light under its way and its number, with no opacity of its own', () => {
    const group = groupOf(reaching(MIDDLE), WIDEST)
    expect(['class', 'data-pass', 'opacity'].map(named => markup.attributeOf(group, named)))
      .toStrictEqual([`tm-cycle-${WIDEST.way}`, String(WIDEST.number), undefined])
  })

  it('writes the share of its light a pass has eased out to as its group’s opacity', () => {
    const time = crossed(FIRST) + LAYING.fade / 2
    expect(markup.attributeOf(groupOf(time, FIRST), 'opacity')).toBe(fixed(laidAt(time, FIRST)!.share, 3))
  })
})

describe('how long a pass’s light eases out', () => {
  it.each([
    ['over its fade where the pass after rises sooner', FIRST, LAYING.fade],
    ['until half a fade after the pass after rises, through a stretch where none flies', SECOND,
      THIRD.day - SECOND.day - RISES - BEGINS + LAYING.fade / 2]
  ])('eases out %s', (_, flight, span) => {
    expect(LIGHT.easing(NETWORK, flight, BEGINS, RISES)).toBeCloseTo(span, 9)
  })

  it('counts the days to the pass after, reading the cycle as a loop', () => {
    const last = flights.at(-1)!
    expect(LIGHT.easing(NETWORK, last, 0, 0)).toBeCloseTo(length - last.day + FIRST.day + LAYING.fade / 2, 9)
  })

  it('eases the light out over the fade where the next pass flies a day after, and lays nothing then',
    () => {
      const eased  = crossed(FIRST)
      const shares = [0.5, 0.99, 1.01].map(share => laidAt(eased + share * LAYING.fade, FIRST)?.share)
      expect([shares[0]! > 0, shares[0]! < 1, shares[1]! < 0.01, shares[2]])
        .toStrictEqual([true, true, true, undefined])
    })

  it('runs a pass’s light on evenly above the least its laying sets', () => {
    const time  = crossed(FIRST) + 0.3 * LAYING.fade
    const share = laidAt(time, FIRST)!.share
    const dim   = new Light({ ...LAYING, least: 0.3 })
    expect(dim.laid(FIRST, lightingAt(time))!.share).toBeCloseTo((share - 0.3) / 0.7, 9)
  })

  it('reaches none at the least of a pass’s light, which the widget sets to none', () => {
    const time  = crossed(FIRST) + 0.8 * LAYING.fade
    const share = laidAt(time, FIRST)!.share
    const dim   = new Light({ ...LAYING, least: share + 0.01 })
    expect([LAYING.least, share > 0, dim.laid(FIRST, lightingAt(time))]).toStrictEqual([0, true, undefined])
  })

  it('lingers through the longest stretch where no pass flies, easing out until the next pass rises', () => {
    const before = flights.findLast(flight => flight.day < QUIET)!
    const share  = laidAt(QUIET, before)?.share
    expect([share! > 0, share! < 1, laidAt(QUIET, FIRST)]).toStrictEqual([true, true, undefined])
  })
})

describe('when a pass’s rings land beneath the light', () => {
  it.each(WAYS)('lands each of the %s pass’s rings as the front crosses its foot', (_, flight) => {
    const ground = Ground.of(flight, NETWORK.plate)
    const apart  = flight.covers.map(station => {
      const landing = LIGHT.landing(NETWORK, flight, station, schemas.SETTLING)
      return Math.abs(laidAt(landing, flight)!.front - ground.foot(NETWORK.place(station)))
    })
    expect(Math.max(...apart)).toBeLessThan(1e-6)
  })

  it('times the cycle’s rings by the playhead', () => {
    const landing = new Cycle(NETWORK, 0).rings.filter(ring => ring.number === WIDEST.number)
    expect(landing.map(ring => ring.landing))
      .toStrictEqual(WIDEST.covers.map(station => LIGHT.landing(NETWORK, WIDEST, station, schemas.SETTLING)))
  })
})

describe('a pass’s half swaths as they unroll', () => {
  it.each([
    ['nothing before the front reaches the part shown', reaching(ENTER) - 0.01, undefined],
    ['from where they enter the part shown to the front', reaching(MIDDLE),
      { from: ENTER, share: 1, to: MIDDLE.toFixed(6), unrolled: (0.5).toFixed(6) }],
    ['the whole part shown at their full light once the front has crossed it', crossed(),
      { from: ENTER, share: 1, to: LEAVE.toFixed(6), unrolled: (1).toFixed(6) }]
  ])('lays %s', (_, time, stands) => {
    expect(standing(time)).toStrictEqual(stands)
  })

  it('lays the cycle’s last pass on into the next lap only once a lap before has drawn it', () => {
    const last = flights.at(-1)!
    expect([laidAt(0.01, last, 2)?.flight, laidAt(0.01, last, 1)]).toStrictEqual([last, undefined])
  })

  it('lays the cycle’s first pass in the close of the lap before, so it never starts partway', () => {
    const [enters] = Ground.of(FIRST, NETWORK.plate).shown(LAYOUT.shown)
    const early    = reaching(enters, FIRST)
    expect([early < 0, laidAt(length + early + 0.01, FIRST)?.from]).toStrictEqual([true, enters])
  })

  it('runs the front on from before its lead where a drawing shows more than the plate’s own height', () => {
    const tall                         = new Layout(NETWORK.plate, { scale: 0.5, size: [320, 900] })
    const { crossing: [enter, leave] } = Ground.of(FIRST, NETWORK.plate)
    const late                         = 0.05
    const laid                         = LIGHT.laid(FIRST, {
      ...lightingAt(length + FIRST.day - lead - late),
      layout: tall
    })
    expect(laid?.front).toBeCloseTo(enter - late * (leave - enter) / (lead + spread), 6)
  })

  it('draws nothing on the opening lap, not even the mask', () => {
    expect(swathsAt(WIDEST.day, 0)).toBe('')
  })
})

describe('the light along the track', () => {
  it('fills the stretch laid, as one shape under one group lighting every pass alike', () => {
    const time = reaching(MIDDLE)
    const laid = laidAt(time)!
    const held = markup.elementsIn(swathsAt(time))
    expect([markup.partsOf(held, 'tr-cycle-glow').length, markup.attributeOf(lightAt(time).node, 'd')])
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
    expect(LIGHT.lit(across)).toBe(lit)
  })

  it('stands fullest just past the inner edge, falling off toward the outer edge', () => {
    const lit = [LAYING.inner, 0.4, 0.7].map(across => LIGHT.lit(across))
    expect(lit).toStrictEqual(lit.toSorted((one, other) => other - one))
  })

  it.each([
    { half: 'left', rightward: false, runs: ['1', '0'] },
    { half: 'right', rightward: true, runs: ['0', '1'] }
  ])('runs the $half half’s gradient from its inner edge outward', ({ rightward, runs }) => {
    const [gradient] = markup.elementsIn(LIGHT.half('a-half', rightward))
    expect(['x1', 'x2'].map(named => markup.attributeOf(gradient!.node, named))).toStrictEqual(runs)
  })

  it('stops the gradient dark at both outer edges and at both inner edges, across the gap at nadir', () => {
    const dark = stops().filter(([, opacity]) => opacity === 0).map(([offset]) => offset!)
    expect([dark.length, dark[0], dark[1]! < 50, dark[2]! > 50, dark[3]])
      .toStrictEqual([4, 0, true, true, 100])
  })

  it('stands the gradient at the middle of the stretch shown, however far the front has run', () => {
    const [[, left], [, right]] = Ground.of(WIDEST, NETWORK.plate).across(MIDDLE)
    const axes                  = [WIDEST.day, WIDEST.day + spread / 2].map(time => {
      const held     = markup.elementsIn(swathsAt(time))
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
      const held   = markup.elementsIn(swathsAt(WIDEST.day))
      const glow   = markup.partOf(held, 'tr-cycle-glow')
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
