import * as svg                  from '@tidemark/kit/drawing'
import { geoIdentity, geoPath } from 'd3-geo'

import { DAY }        from '../../common/dates.ts'
import * as schedule  from '../../schedule/schedule.ts'
import type { Plate } from './plate.ts'

/**
 * A half swath as a drawing lights it, its two edges and the area between
 * them, each as a path.
 */
export interface Swept {
  edges : string
  wash  : string
}

/**
 * One pass over the coast as a cycle flies it, meaning its number, how many
 * days into the cycle it flies, the median over every look due from it, each
 * counted from the start of the cycle it falls in, whether it flies north, and
 * the places it covers by their keys, in the order it reaches them.
 */
export class Flight {
  readonly covers : readonly string[]
  readonly day    : number
  readonly north  : boolean
  readonly number : number

  /**
   * How far west and east the pass's half swaths reach on the plate.
   */
  readonly #across : readonly [west: number, east: number]
  /**
   * Each of the pass's two half swaths on the plate, as its outline and as
   * the area inside it.
   */
  readonly #halves : readonly { edges: GeoJSON.LineString, wash: GeoJSON.Polygon }[]

  constructor(pass: schedule.Pass, places: readonly schedule.Place[], plate: Plate) {
    const offsets = places
      .flatMap(place => place.looks.filter(look => look.pass_number === pass.number))
      .map(look => (look.time - schedule.CYCLES.findLast(one => one.start <= look.time)!.start) / DAY)
      .toSorted((one, other) => one - other)
    const along  = plate.along(pass)
    const halves = schedule.HALVES.get(pass.number)!
      .map(outline => outline.map(point => [...plate.project(point)]))
    this.covers = places
      .filter(place => place.numbers.includes(pass.number))
      .map(place => ({ along: along(place), station: place.station }))
      .toSorted((one, other) => one.along - other.along)
      .map(one => one.station)
    this.day     = offsets[Math.floor(offsets.length / 2)]!
    this.north   = schedule.northbound(pass)
    this.number  = pass.number
    this.#halves = halves.map(outline => {
      const ring = [...outline, outline[0]!]
      return {
        edges : { coordinates: ring, type: 'LineString' },
        wash  : { coordinates: [ring], type: 'Polygon' }
      }
    })
    const [[west], [east]] = geoPath(geoIdentity())
      .bounds({ geometries: this.#halves.map(({ wash }) => wash), type: 'GeometryCollection' })
    this.#across = [west, east]
  }

  /**
   * The day of the cycle the pass flies on, counting the first as day 1.
   */
  get dated(): number {
    return Math.floor(this.day) + 1
  }

  /**
   * The way the pass flies over the coast, as a word.
   */
  get way(): 'north' | 'south' {
    return this.north ? 'north' : 'south'
  }

  /**
   * When the pass's ring lands on a place it covers, in days into the cycle,
   * where its rings land one after another, evenly, over `spread` days from
   * the day it flies.
   */
  landing(station: string, spread: number): number {
    return this.day + spread * this.covers.indexOf(station) / this.covers.length
  }

  /**
   * The pass's two half swaths over the part of the plate a drawing shows,
   * from `top` down `height`, lit over a stretch as tall as that part. The
   * stretch runs `share` of the way from wholly short of the edge the pass
   * comes on at, the foot for a pass flying north, to wholly past the edge it
   * leaves by, so the swaths sweep on over the part and then off it. Each
   * comes back as its two edges and the area between them, cut to where the
   * lit stretch and the part overlap, or nothing where they do not.
   */
  swept(share: number, { height, top }: { height: number, top: number }): Swept[] {
    const [west, east] = this.#across
    const from         = svg.lerp(-height, height, share)
    const start        = this.north ? top - from : top + from
    const [high, low]  = [Math.max(top, start), Math.min(top, start) + height]
    if (low <= high) return []
    const cut = geoPath(geoIdentity().clipExtent([[west, high], [east, low]])).digits(1)
    return this.#halves.flatMap(({ edges, wash }) => {
      const [lined, washed] = [cut(edges), cut(wash)]
      return lined && washed ? [{ edges: lined, wash: washed }] : []
    })
  }
}
