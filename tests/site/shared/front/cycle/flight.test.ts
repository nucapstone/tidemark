import { describe, expect, it } from 'vitest'

import { Network }   from '../../../../../docs/.vitepress/lib/shared/front/cycle/network.ts'
import * as schedule from '../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'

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
