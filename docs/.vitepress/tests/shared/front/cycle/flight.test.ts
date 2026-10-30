import { describe, expect, it } from 'vitest'

import { Network }   from '../../../../lib/shared/front/cycle/network.ts'
import * as schedule from '../../../../lib/shared/schedule/schedule.ts'
import * as markup   from '../../../common/harness/markup.ts'

const NETWORK = new Network()

describe('a pass as the cycle flies it', () => {
  it.for(NETWORK.flights.map(flight => [flight.number, flight] as const))(
    'flies pass %i within the cycle, on the day the dates name it by', ([, flight]) => {
      expect(flight.day).toBeGreaterThanOrEqual(0)
      expect(flight.day).toBeLessThan(NETWORK.length)
      expect(flight.dated).toBe(Math.floor(flight.day) + 1)
    })

  it.for(NETWORK.flights.map(flight => [flight.number, flight] as const))(
    'covers with pass %i every place whose passes name it, flying the way its heading says', ([number, flight]) => {
      const covered = schedule.PLACES.filter(place => place.numbers.includes(number)).map(place => place.station)
      expect(flight.covers.toSorted()).toStrictEqual(covered.toSorted())
      expect(flight.way).toBe(['south', 'north'][Number(schedule.northbound(schedule.PASSES.get(number)!))])
    })

  it.for(NETWORK.flights.map(flight => [flight.number, flight] as const))(
    'reaches the places pass %i covers in the order they lie along its track', ([number, flight]) => {
      const pass  = schedule.PASSES.get(number)!
      const along = flight.covers.map(station => NETWORK.plate.along(pass)(NETWORK.place(station)))
      expect(along).toStrictEqual(along.toSorted((one, other) => one - other))
    })
})

describe('when a pass’s rings land', () => {
  const flight = NETWORK.widest

  it('lands the first ring on the day the pass flies and the rest evenly over the spread', () => {
    const landings = flight.covers.map(station => flight.landing(station, 1.4))
    expect(landings[0]).toBe(flight.day)
    expect(landings.at(-1)).toBeCloseTo(flight.day + 1.4 * (flight.covers.length - 1) / flight.covers.length)
    expect(landings).toStrictEqual(landings.toSorted((one, other) => one - other))
  })

  it('lands every ring at once where the pass spreads them over no time', () => {
    expect(new Set(flight.covers.map(station => flight.landing(station, 0)))).toStrictEqual(new Set([flight.day]))
  })
})

describe('a pass’s half swaths as it sweeps over the plate', () => {
  const shown = { height: NETWORK.plate.height, top: 0 }

  /**
   * How far down the plate the lit stretch of each of the pass's half swaths
   * runs `share` of the way through its sweep, from its top to its foot.
   */
  const lit = (north: boolean, share: number): number[][] => {
    const flight = NETWORK.flights.find(one => one.north === north)!
    return flight.swept(share, shown)
      .map(({ wash }) => markup.numbersOf(wash).filter((_, index) => index % 2 === 1))
      .map(downs => [Math.min(...downs), Math.max(...downs)])
  }

  it.each([0, 1])('lights none of either half swath %i of the way through', share => {
    expect([lit(true, share), lit(false, share)]).toStrictEqual([[], []])
  })

  it.each([
    ['north', true, [shown.height / 2, shown.height]],
    ['south', false, [0, shown.height / 2]]
  ] as const)('sweeps a pass flying %s on from the edge it comes on at', (_, north, span) => {
    expect(lit(north, 0.25)).toStrictEqual([span, span])
  })

  it('lights neither half swath where the part a drawing shows lies wholly past the swaths', () => {
    expect(NETWORK.flights[0]!.swept(0.5, { height: shown.height, top: 10 * shown.height })).toStrictEqual([])
  })

  it('lights both half swaths over the whole plate midway, as their edges beside the area between', () => {
    const swept = NETWORK.flights[0]!.swept(0.5, shown)
    expect(swept.map(({ edges, wash }) => [wash.endsWith('Z'), edges.includes('Z')]))
      .toStrictEqual([[true, false], [true, false]])
  })
})
