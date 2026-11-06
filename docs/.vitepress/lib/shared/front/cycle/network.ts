import * as svg from '@tidemark/kit/drawing'

import { DAY }       from '../../common/dates.ts'
import * as schedule from '../../schedule/schedule.ts'
import { Flight }    from './flight.ts'
import { Plate }     from './plate.ts'

type Place = schedule.Place

/**
 * What the network's drawing shows, which a reader hears in place of it.
 */
export const CYCLE_SAID = 'Every gauge on the Maine coast, ringed once for each pass whose swath covers it'

/**
 * Every place the catalog names on the Maine coast, also from west to east,
 * the plate they are drawn on, every pass whose swath covers one, in the order
 * a cycle flies them, and how many days a cycle runs, as the front page's
 * network section reads them.
 */
export class Network {
  /**
   * Every place from west to east across the plate, the order a keyboard
   * reaches them in.
   */
  readonly eastward : readonly Place[]
  readonly flights  : readonly Flight[]
  /**
   * The highest number among the passes, whose digits the card pads every
   * pass's number to.
   */
  readonly highest : number
  readonly length  : number
  readonly places  : readonly Place[]
  readonly plate   : Plate
  /**
   * How many places a strip lists at most, as a pass covers them or as they
   * share a pass with one place.
   */
  readonly slots: number

  readonly #flown  : ReadonlyMap<number, Flight>
  readonly #placed : ReadonlyMap<string, Place>

  constructor(places: readonly Place[] = schedule.PLACES) {
    const numbers = new Set(places.flatMap(place => place.numbers))
    this.places   = places
    this.plate    = new Plate(places)
    this.eastward = places.toSorted((one, other) => this.plate.at(one)[0] - this.plate.at(other)[0])
    this.flights  = [...numbers]
      .map(number => new Flight(schedule.PASSES.get(number)!, places, this.plate))
      .toSorted((one, other) => one.day - other.day)
    this.highest  = Math.max(...numbers)
    this.length   = (schedule.CYCLES[1]!.start - schedule.CYCLES[0]!.start) / DAY
    this.#flown   = new Map(this.flights.map(flight => [flight.number, flight]))
    this.#placed  = new Map(places.map(place => [place.station, place]))
    this.slots    = Math.max(
      ...this.flights.map(flight => flight.covers.length),
      ...places.map(place => this.sharing(place).length)
    )
  }

  /**
   * Every place a pass's swath covers.
   */
  get covered(): Place[] {
    return this.places.filter(place => place.numbers.length > 0)
  }

  /**
   * How many whole days the cycle is named for.
   */
  get days(): number {
    return Math.ceil(this.length)
  }

  /**
   * Every place no pass covers, which sits in the gap of each pass near it.
   */
  get gapped(): Place[] {
    return this.places.filter(place => place.numbers.length === 0)
  }

  /**
   * The places most passes cover.
   */
  get most(): Place[] {
    const most = Math.max(...this.places.map(place => place.numbers.length))
    return this.places.filter(place => place.numbers.length === most)
  }

  /**
   * The place of every ring a cycle settles, one for each pass over each place
   * it covers, in the order the cycle flies its passes and each pass reaches its
   * places.
   */
  get ringed(): Place[] {
    return this.flights.flatMap(flight => this.coveredBy(flight))
  }

  /**
   * The pass covering the most places, the first of them where passes tie.
   */
  get widest(): Flight {
    return this.flights.reduce((most, flight) => flight.covers.length > most.covers.length ? flight : most)
  }

  /**
   * The pass the cycle flies after `flight`, reading the cycle as a loop.
   */
  after(flight: Flight): Flight {
    return this.flights[(this.flights.indexOf(flight) + 1) % this.flights.length]!
  }

  /**
   * The places a pass covers, in the order it reaches them.
   */
  coveredBy(flight: Flight): Place[] {
    return flight.covers.map(station => this.place(station))
  }

  /**
   * The pass a number names.
   */
  flight(number: number): Flight {
    return this.#flown.get(number)!
  }

  /**
   * The passes covering a place, in the order the cycle flies them.
   */
  flightsOver(place: Place): Flight[] {
    return this.flights.filter(flight => flight.covers.includes(place.station))
  }

  /**
   * The place nearest `at` on the plate, within `within` of it, or nothing
   * where no place stands that near.
   */
  nearest(at: svg.Point, within: number): Place | undefined {
    return this.places
      .map(place => ({ apart: svg.distance(this.plate.at(place), at), place }))
      .filter(one => one.apart <= within)
      .toSorted((one, other) => one.apart - other.apart)[0]?.place
  }

  /**
   * The place a key names.
   */
  place(station: string): Place {
    return this.#placed.get(station)!
  }

  /**
   * Every other place a pass covering `place` also covers.
   */
  sharing(place: Place): Place[] {
    const shared = new Set(this.flightsOver(place).flatMap(flight => flight.covers))
    return this.places.filter(other => other !== place && shared.has(other.station))
  }
}
