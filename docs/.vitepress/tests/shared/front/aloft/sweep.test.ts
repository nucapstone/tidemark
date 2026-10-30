import { describe, expect, it } from 'vitest'

import { Ground }                        from '../../../../lib/shared/front/aloft/ground.ts'
import { SWEEPING, Sweep }               from '../../../../lib/shared/front/aloft/sweep.ts'
import { Cycle }                         from '../../../../lib/shared/front/cycle/cycle.ts'
import type { Lighting }                 from '../../../../lib/shared/front/cycle/frame.ts'
import { Ruler }                         from '../../../../lib/shared/front/cycle/ruler.ts'
import * as schemas                      from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NETWORK, WAYS, passOf } from '../../../common/front/cycle.ts'
import * as markup                       from '../../../common/harness/markup.ts'

const SWEEP          = new Sweep()
const SPEC           = schemas.headed(SWEEP)
const RULER          = new Ruler(NETWORK, 640, SPEC.ruler)
const WIDEST         = NETWORK.widest
const GROUND         = Ground.of(WIDEST, NETWORK.plate)
const { run, tail }  = SWEEPING
/**
 * When the widest pass's bar leaves the plate drawn at its own size, which it
 * crosses in the sweep's run with the pass's day at its middle.
 */
const LEAVES         = WIDEST.day + run / 2
/**
 * How far along the widest pass's track the plate drawn at its own size begins
 * and ends.
 */
const [ENTER, LEAVE] = GROUND.shown(LAYOUT.shown)
/**
 * How long the wake takes to follow the bar off the plate, at the pace the bar
 * crosses the plate's height in the sweep's run.
 */
const TRAILS         = tail * run / (LEAVE - ENTER)

/**
 * What the sweep reads at `time` days into the cycle.
 */
const lighting = (time: number): Lighting =>
  ({ cycle: new Cycle(NETWORK, time, 1, SPEC), layout: LAYOUT, network: NETWORK, spec: SPEC })

/**
 * Every element the sweep lays on the plate for `flight` at `time` days into
 * the cycle.
 */
const swept = (time: number, flight = WIDEST): markup.Held[] => passOf(SWEEP.swaths(lighting(time)), flight)

/**
 * The middle of `flight`'s bar at `time`, as the drawing writes it, or nothing
 * where its bar crosses no part of the plate.
 */
const dot = (time: number, flight = WIDEST): number[] | undefined => {
  const [nadir] = markup.partsOf(swept(time, flight), 'tm-cycle-nadir')
  return nadir && markup.placed(nadir, 'cx', 'cy')
}

/**
 * Every tether the sweep draws over the widget at `time` days into the cycle.
 */
const tethered = (time: number): string => SWEEP.tied(lighting(time), RULER)

/**
 * A point as a drawing writes it, to a tenth of a pixel.
 */
const written = (point: readonly number[]): number[] => point.map(value => Number(value.toFixed(1)))

describe('when a sweep lands each ring', () => {
  it.each(WIDEST.covers)('lands the ring on %s as the bar crosses it', station => {
    const landing = SWEEP.landing(NETWORK, WIDEST, station)
    expect(dot(landing)).toStrictEqual(written(GROUND.nadir(GROUND.foot(NETWORK.place(station)))))
  })

  it.each(WAYS)('passes the %s pass’s bar over the plate’s middle on the day it flies', (_, flight) => {
    expect(Math.abs(dot(flight.day, flight)![1]! - NETWORK.plate.height / 2)).toBeLessThan(1)
  })

  it('lands each pass’s rings in the order its bar crosses its places', () => {
    const rings = new Cycle(NETWORK, 0, 1, SPEC).rings.filter(ring => ring.number === WIDEST.number)
    expect(rings.toSorted((one, other) => one.landing - other.landing).map(ring => ring.place.station))
      .toStrictEqual(WIDEST.covers)
  })
})

describe('the sweep over the plate', () => {
  it('draws nothing of a pass before its bar reaches the part of the plate a drawing shows', () => {
    expect(swept(WIDEST.day - run)).toStrictEqual([])
  })

  it('draws the bar across both half swaths, its middle on the track, over the wake behind it', () => {
    const held = swept(WIDEST.day)
    expect([markup.partsOf(held, 'tm-cycle-bar').length, markup.partsOf(held, 'tm-cycle-wake').length])
      .toStrictEqual([2, 2])
  })

  it('runs the wake its length back along the track from the bar', () => {
    const [enter, leave] = GROUND.shown(LAYOUT.shown)
    const [[inner]]      = GROUND.across((enter + leave) / 2 - tail)
    const [wake]         = markup.partsOf(swept(WIDEST.day), 'tm-cycle-wake')
    expect(markup.numbersOf(markup.attributeOf(wake!, 'd')).slice(0, 2)).toStrictEqual(written(inner))
  })

  it('carries the wake off the plate behind the bar once the bar has left, then draws nothing', () => {
    const trailing = swept(LEAVES + TRAILS / 2)
    const parts    = ['tm-cycle-bar', 'tm-cycle-wake'].map(part => markup.partsOf(trailing, part).length)
    expect(parts).toStrictEqual([0, 2])
    expect(swept(LEAVES + TRAILS + 0.01)).toStrictEqual([])
  })
})

describe('the tether from the craft', () => {
  it('runs from above the craft’s middle on the ruler to the middle of the bar on the coast', () => {
    const [tether] = markup.partsOf(markup.elementsIn(tethered(WIDEST.day)), 'tm-cycle-tether')
    const points   = markup.numbersOf(markup.attributeOf(tether!, 'd'))
    const [x, y]   = SWEEP.stands(RULER, new Cycle(NETWORK, WIDEST.day, 1, SPEC))
    expect([points.slice(0, 2), points.slice(-2)])
      .toStrictEqual([written(LAYOUT.ruled([x, y - SWEEPING.lift])), dot(WIDEST.day)])
  })

  it('draws none, and so no fan, once every bar has left the plate', () => {
    expect(tethered(LEAVES + 0.01)).toBe('')
  })
})
