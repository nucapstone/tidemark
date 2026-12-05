import { distance }             from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { DAY }       from '../../../../../docs/.vitepress/lib/shared/common/dates.ts'
import { Network }   from '../../../../../docs/.vitepress/lib/shared/front/cycle/network.ts'
import * as schedule from '../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'

const NETWORK  = new Network()
const PORTLAND = schedule.placeOf('NWLON_8418150')

const passed = (place: schedule.Place): number => place.numbers.length

describe('the network a cycle plays', () => {
  it('holds every place the catalog names, and every pass covering one, in the order the cycle flies them', () => {
    expect(NETWORK.places).toBe(schedule.PLACES)
    const numbers = new Set(schedule.PLACES.flatMap(place => place.numbers))
    expect(new Set(NETWORK.flights.map(flight => flight.number))).toStrictEqual(numbers)
    expect(NETWORK.flights.map(flight => flight.day))
      .toStrictEqual(NETWORK.flights.map(flight => flight.day).toSorted((one, other) => one - other))
  })

  it('runs as long as one cycle of the orbit, named for the whole days it spans', () => {
    expect(NETWORK.length).toBeCloseTo((schedule.CYCLES[1]!.start - schedule.CYCLES[0]!.start) / DAY)
    expect(NETWORK.days).toBe(21)
  })

  it('splits the places between those a pass covers and those in the gap of every pass', () => {
    expect([...NETWORK.covered, ...NETWORK.gapped].toSorted((one, other) => one.longitude - other.longitude))
      .toStrictEqual(schedule.PLACES)
    expect(NETWORK.gapped.filter(place => passed(place) !== 0)).toStrictEqual([])
  })

  it('settles a ring for each pass over each place it covers, in the order the cycle flies them', () => {
    expect(NETWORK.ringed).toHaveLength(schedule.PLACES.reduce((total, place) => total + passed(place), 0))
    const [first] = NETWORK.flights
    expect(NETWORK.ringed.slice(0, first!.covers.length)).toStrictEqual(NETWORK.coveredBy(first!))
  })

  it('names the places most passes cover, and the pass covering the most places', () => {
    const most = Math.max(...schedule.PLACES.map(passed))
    expect(NETWORK.most.map(passed)).toStrictEqual(NETWORK.most.map(() => most))
    expect(NETWORK.widest.covers).toHaveLength(Math.max(...NETWORK.flights.map(flight => flight.covers.length)))
  })

})

describe('the order a keyboard reaches the places in', () => {
  it('runs every place once from west to east across the plate', () => {
    const across = NETWORK.eastward.map(place => NETWORK.plate.at(place)[0])
    expect([new Set(NETWORK.eastward), across])
      .toStrictEqual([new Set(NETWORK.places), across.toSorted((one, other) => one - other)])
  })
})

describe('the passes over a place and the places sharing one', () => {
  it('keeps a slot in a strip for as many places as one pass covers or one place shares a pass with', () => {
    expect(NETWORK.slots).toBe(Math.max(
      NETWORK.widest.covers.length,
      ...schedule.PLACES.map(place => NETWORK.sharing(place).length)
    ))
  })

  it('finds every pass over a place, and every other place one of them covers', () => {
    const over = NETWORK.flightsOver(PORTLAND)
    expect(over.map(flight => flight.number).toSorted((one, other) => one - other))
      .toStrictEqual([...PORTLAND.numbers].toSorted((one, other) => one - other))
    expect(NETWORK.sharing(PORTLAND)).not.toContain(PORTLAND)
    expect(NETWORK.sharing(PORTLAND).filter(other => !over.some(flight => flight.covers.includes(other.station)))).toStrictEqual([])
  })

  it('looks a pass and a place up by the keys they go under', () => {
    expect(NETWORK.flight(NETWORK.widest.number)).toBe(NETWORK.widest)
    expect(NETWORK.place(PORTLAND.station)).toBe(PORTLAND)
  })
})

describe('reaching a place on the plate', () => {
  const at = NETWORK.plate.at(PORTLAND)

  it.each([
    { found: PORTLAND, said: 'finds the place', shift: 2 },
    { found: undefined, said: 'finds nothing', shift: 12 }
  ])('$said for a point $shift away, where the pointer reaches 5', ({ found, shift }) => {
    expect(NETWORK.nearest([at[0] + shift, at[1]], 5)).toBe(found)
  })

  it('finds the nearer of two places within reach', () => {
    const near = NETWORK.places
      .filter(place => place !== PORTLAND)
      .toSorted((one, other) => distance(NETWORK.plate.at(one), at) - distance(NETWORK.plate.at(other), at))[0]!
    expect(NETWORK.nearest(at, distance(NETWORK.plate.at(near), at) + 1)).toBe(PORTLAND)
  })
})
