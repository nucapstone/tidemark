import * as svg from '@tidemark/kit/drawing'

import { BEAM, type Swath } from '../../drawing/schemas.ts'
import type { Cycle }       from '../cycle/cycle.ts'
import type { Flight }      from '../cycle/flight.ts'
import type { Lighting }    from '../cycle/frame.ts'
import type { Network }     from '../cycle/network.ts'
import type { Named }       from '../cycle/plate.ts'
import type * as schemas    from '../cycle/schemas.ts'
import { satellite }        from './craft.ts'
import type { Terrain }     from './terrain.ts'

/**
 * The craft that flies along the ruler in place of its bar, the satellite the
 * site's scenes draw, at `scale` of their size, the rule's days running `inset`
 * in from each end so the craft stays inside the ruler at either end. It holds
 * a lane `lane` high above the ruler's marks, its two half swaths opening onto
 * the rule beneath it as the scenes' `beam` scaled with it.
 */
interface Craft {
  beam  : Swath
  inset : number
  lane  : number
  scale : number
}

export const CRAFT: Craft = { beam: BEAM, inset: 32, lane: 40, scale: 0.45 }

/**
 * How the marks on the plate and the rings settle beneath a take of the craft,
 * over the numbers the cycle's settings give.
 */
interface Settles {
  marks : Partial<schemas.Marks>
  rings : Partial<schemas.Rings>
}

/**
 * How the plate settles beneath every take of the craft, with no count rising
 * beside a place, since the take leaves its rings to count, and the cycle's
 * close carrying the rings off one after another over `stagger` days in the
 * order they landed, so the last frame of a lap runs on into the first of the
 * next.
 */
export const SETTLES: Settles = { marks: { tally: 0 }, rings: { stagger: 2.2 } }

/**
 * When a pass's light begins to ease out, `begins` days after the pass flies,
 * the `fade` days it eases out over at the least, and how many days before the
 * pass after flies its light `rises`.
 */
interface Easing {
  begins : number
  fade   : number
  rises  : number
}

/**
 * A playhead flying the satellite the site's scenes draw over the cycle's
 * ruler in place of its bar, its two half swaths opening beneath it onto the
 * rule, and each pass's two half swaths drawn over the coast as the pass
 * flies, in the way each take of it sets, beneath the coast's pen line and
 * apart from the passes' pins in the paint the cycle's sheets give
 * `tm-cycle-swath`. Each take settles the plate's marks and its rings as
 * `settles` sets, and lays `terrain` on the plate beneath its light where it
 * names one.
 */
export abstract class Aloft {
  readonly craft    : Craft
  readonly paint    = 'swath'
  readonly settles  : Settles
  readonly terrain? : Terrain

  constructor(settles: Settles = SETTLES, craft: Craft = CRAFT, terrain?: Terrain) {
    this.craft   = craft
    this.settles = settles
    this.terrain = terrain
  }

  /**
   * How many days after `flight` the pass after it flies, reading the cycle as
   * a loop.
   */
  apart({ flights, length }: Network, flight: Flight): number {
    const next = flights[(flights.indexOf(flight) + 1) % flights.length]!
    return (next.day - flight.day + length) % length
  }

  /**
   * How many days `flight`'s light takes to ease out once it begins to, its
   * fade at the least, or on until half a fade after the next pass's light
   * rises where that runs longer, so the plate eases on through a stretch where
   * no pass flies.
   */
  easing(network: Network, flight: Flight, { begins, fade, rises }: Easing): number {
    return Math.max(fade, this.apart(network, flight) - rises - begins + fade / 2)
  }

  /**
   * The share of its light a pass stands at where its easing gives it `share`,
   * running evenly from none at `least` up to all of it at all of it.
   */
  faded(share: number, least: number): number {
    return svg.clamp((share - least) / (1 - least))
  }

  /**
   * How many days ago `flight` flew at the moment `cycle`, below zero before it
   * flies, reading the cycle as a loop over the stretch from before it to
   * `after` days past it, as the cycle reads it, and a pass early in the lap
   * after as one still to fly where the cycle reads it as long past.
   */
  flown(cycle: Cycle, flight: Flight, after: number): number {
    const flown = cycle.flown(flight, after)
    const ahead = cycle.time - cycle.network.length - flight.day
    return flown > after && ahead > -after ? ahead : flown
  }

  /**
   * The craft at `x` along the ruler, in the middle of its lane, its two half
   * swaths opening onto the ruler's rule `rule` down, under the way the pass
   * flying flies.
   */
  head(x: number, cycle: Cycle, rule: number): string {
    const { beam, lane, scale } = this.craft
    const high                  = -lane / 2
    return svg.el('g', { class: `tm-cycle-${cycle.flying.way}` }, [
      satellite([x, high], scale, { down: rule - high, spec: beam })
    ])
  }

  /**
   * Gathers `marks` under the take's paint, or draws nothing where it lays
   * none.
   */
  painted(marks: readonly string[]): string {
    return marks.length > 0 ? svg.el('g', { class: `tm-cycle-${this.paint}` }, marks) : ''
  }

  /**
   * Gathers `flight`'s `marks` under the way it flies and its number, standing
   * at `share` of their light.
   */
  passed(flight: Flight, share: number, marks: readonly string[]): string {
    return svg.el('g', {
      'class'     : `tm-cycle-${flight.way}`,
      'data-pass' : flight.number,
      ...share < 1 ? { opacity: svg.fixed(share, 3) } : {}
    }, marks)
  }

  /**
   * When a pass's ring lands on `station`, in days into the cycle, where a take
   * times its rings by its own drawing rather than evenly over the fan's
   * spread.
   */
  landing?(network: Network, flight: Flight, station: string, spec: schemas.Settling): number

  /**
   * Each pass's two half swaths over the coast at one moment, drawn across the
   * part of the plate a drawing shows, under the paint and inside the ids
   * `names` gives the drawing.
   */
  abstract swaths(lighting: Lighting, names: Named): string
}

/**
 * A gradient's stop, its offset along the gradient beside the share of its ink
 * it stands at.
 */
type Stop = readonly [offset: number, ink: number]

/**
 * The id a take gives one of its parts in a drawing, after the drawing's shore,
 * which a page holding two drawings keeps apart.
 */
export const partOf = ({ shore }: Named, ...parts: readonly (number | string)[]): string =>
  [shore, ...parts].join('-')

/**
 * The mask `id` across the part of the plate a drawing shows, holding the
 * marks `drawn` lays across that part's box.
 */
export function masked(
  { layout: { shown }, network: { plate } } : Lighting,
  id                                         : string,
  drawn                                      : (bounds: svg.Attributes) => readonly string[]
): string {
  const bounds = plate.part(shown)
  return svg.el('mask', { ...bounds, id, maskUnits: 'userSpaceOnUse' }, drawn(bounds))
}

/**
 * The stops of a gradient in `color`, each at its offset along the gradient
 * beside the share of its ink it stands at.
 */
export const stopped = (color: string, stops: readonly Stop[]): string[] =>
  stops.map(([offset, ink]) => svg.el('stop', {
    'offset'       : svg.percent(offset),
    'stop-color'   : color,
    'stop-opacity' : svg.fixed(ink, 3)
  }))
