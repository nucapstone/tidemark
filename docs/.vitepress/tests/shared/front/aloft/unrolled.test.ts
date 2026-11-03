import { polygon }              from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Ground }              from '../../../../lib/shared/front/aloft/ground.ts'
import { PLAYHEADS }           from '../../../../lib/shared/front/aloft/playheads.ts'
import { UNROLLING, Unrolled } from '../../../../lib/shared/front/aloft/unrolled.ts'
import { Cycle }               from '../../../../lib/shared/front/cycle/cycle.ts'
import type { Flight }         from '../../../../lib/shared/front/cycle/flight.ts'
import * as schemas            from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NAMES, NETWORK, QUIET, WAYS, lightingAt, passOf, swathsAt } from '../../../common/front/cycle.ts'
import * as markup             from '../../../common/harness/markup.ts'

const { unrolled: UNROLLED } = PLAYHEADS
const { lead, spread }       = schemas.SETTLING.fan
const WIDEST                 = NETWORK.widest
const [FIRST]                = NETWORK.flights as [Flight]
const [ENTER, LEAVE]         = Ground.of(WIDEST, NETWORK.plate).shown(LAYOUT.shown)
const MIDDLE                 = (ENTER + LEAVE) / 2

/**
 * The day `flight`'s front stands `at` along its track, crossing the plate's
 * own height from the fan's lead before the pass flies to its spread after.
 */
function reaching(at: number, flight: Flight = WIDEST): number {
  const { crossing: [enter, leave] } = Ground.of(flight, NETWORK.plate)
  return flight.day - lead + (at - enter) * (lead + spread) / (leave - enter)
}

/**
 * The day `flight`'s soft rise has crossed the part of the plate shown, when
 * its light begins to ease out.
 */
const crossed = (flight: Flight = WIDEST): number =>
  reaching(Ground.of(flight, NETWORK.plate).shown(LAYOUT.shown)[1] + UNROLLING.soft, flight)

/**
 * How `flight`'s half swaths stand unrolled `time` days into lap `lap`.
 */
const laidAt = (time: number, flight: Flight = WIDEST, lap = 1) =>
  UNROLLED.laid(flight, lightingAt(time, UNROLLED, lap))

/**
 * Where the widest pass's half swaths stand unrolled `time` days into the
 * cycle, and at what share of their light, or nothing where none stands lit.
 */
function standing(time: number): { from: number, share: number, to: string } | undefined {
  const laid = laidAt(time)
  return laid ? { from: laid.from, share: laid.share, to: laid.to.toFixed(6) } : undefined
}

/**
 * Each of the widest pass's half swaths the take lays `time` days into the
 * cycle.
 */
const halvesAt = (time: number): markup.Held[] =>
  passOf(swathsAt(UNROLLED, time), WIDEST).filter(({ node }) => node.tag === 'path')

/**
 * How the widest pass's half swaths are filled `time` days into the cycle.
 */
const fillsAt = (time: number): (string | undefined)[] =>
  halvesAt(time).map(({ node }) => markup.attributeOf(node, 'fill'))

describe('when a pass’s rings land beneath the unrolling', () => {
  it.each(WAYS)('lands each of the %s pass’s rings as the front crosses its foot', (_, flight) => {
    const ground = Ground.of(flight, NETWORK.plate)
    const apart  = flight.covers.map(station => {
      const landing = UNROLLED.landing(NETWORK, flight, station, schemas.headed(UNROLLED))
      return Math.abs(laidAt(landing, flight)!.front - ground.foot(NETWORK.plate.at(NETWORK.place(station))))
    })
    expect(Math.max(...apart)).toBeLessThan(1e-6)
  })

  it('times the cycle’s rings by the take, in place of their even spread', () => {
    const spec    = schemas.headed(UNROLLED)
    const landing = new Cycle(NETWORK, 0, 1, spec).rings.filter(ring => ring.number === WIDEST.number)
    expect(landing.map(ring => ring.landing))
      .toStrictEqual(WIDEST.covers.map(station => UNROLLED.landing(NETWORK, WIDEST, station, spec)))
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
      const shares = [0.5, 0.99, 1.01].map(share => laidAt(eased + share * UNROLLING.fade, FIRST)?.share)
      expect([shares[0]! > 0, shares[0]! < 1, shares[1]! < 0.01, shares[2]])
        .toStrictEqual([true, true, true, undefined])
    })

  it('reaches none at the take’s least of a pass’s light, which the widget sets to none', () => {
    const time  = crossed(FIRST) + 0.8 * UNROLLING.fade
    const share = laidAt(time, FIRST)!.share
    const dim   = new Unrolled({ ...UNROLLING, least: share + 0.01 })
    expect([UNROLLING.least, share > 0, dim.laid(FIRST, lightingAt(time, dim))])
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

  it('lays nothing on the opening lap, whose rings the page drew settled', () => {
    expect(swathsAt(UNROLLED, WIDEST.day, 0)).toBe('')
  })
})

describe('the light the unrolling lays', () => {
  it('fills each half swath over the stretch laid, under one group lighting every pass alike', () => {
    const time  = reaching(MIDDLE)
    const laid  = laidAt(time)!
    const held  = markup.elementsIn(swathsAt(UNROLLED, time))
    const drawn = halvesAt(time).map(({ node }) => markup.attributeOf(node, 'd'))
    expect([markup.partsOf(held, 'tm-cycle-light').length, drawn])
      .toStrictEqual([1, laid.ground.stretch(laid.from, laid.to).map(outline => polygon(outline))])
  })

  it('rises along a gradient behind the front while its soft stretch stands inside the half swaths', () => {
    const rising = `url(#${NAMES.shore}-front-${WIDEST.number})`
    expect([fillsAt(reaching(MIDDLE)), fillsAt(crossed() + 0.001)])
      .toStrictEqual([[rising, rising], [undefined, undefined]])
  })
})
