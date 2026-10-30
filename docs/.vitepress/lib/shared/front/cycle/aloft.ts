import * as svg                      from '@tidemark/kit/drawing'
import { smoothstep }                from '@tidemark/kit/drawing'
import { geoClipRectangle, geoPath } from 'd3-geo'

import { BEAM, type Swath } from '../../drawing/schemas.ts'
import * as schedule        from '../../schedule/schedule.ts'
import { satellite }        from './craft.ts'
import type { Cycle }       from './cycle.ts'
import type { Flight }      from './flight.ts'
import type { Network }     from './network.ts'
import type { Plate }       from './plate.ts'
import type * as schemas    from './schemas.ts'

/**
 * The craft that flies along the ruler in place of its bar, the satellite the
 * site's scenes draw, at `scale` of their size, the rule's days running `inset`
 * in from each end so the craft stays inside the ruler at either end. It holds
 * a lane `lane` high above the ruler's marks, its two half swaths opening onto
 * the rule beneath it as the scenes' `beam` scaled with it. A pass's half
 * swaths lit across the plate rise over `lit.rise` days from when its lines
 * set off, stand lit until its last ring lands, and fade over `lit.fade` days
 * after, down to `lit.kept` of their light where a playhead keeps them until
 * the cycle closes.
 */
interface Craft {
  beam  : Swath
  inset : number
  lane  : number
  lit   : { fade: number, kept: number, rise: number }
  scale : number
}

/**
 * A pass's two half swaths on a plate, each as its outline and as the area
 * inside it, beside how far west and east they reach.
 */
interface Halves {
  across : readonly [west: number, east: number]
  cut?   : { height: number, swept: Swept[], top: number }
  rings  : readonly { edges: GeoJSON.LineString, wash: GeoJSON.Polygon }[]
}

/**
 * The part of the plate a drawing shows, from `top` down `height` in the
 * plate's units.
 */
interface Shown {
  height : number
  top    : number
}

/**
 * How a pass's two half swaths stand lit at one moment, their edges at `edges`
 * of their light and the area between at `wash` of its own.
 */
export interface Lit {
  edges : number
  wash  : number
}

/**
 * A half swath as a drawing lights it, its two edges and the area between
 * them, each as a path.
 */
export interface Swept {
  edges : string
  wash  : string
}

export const CRAFT: Craft = {
  beam  : BEAM,
  inset : 32,
  lane  : 40,
  lit   : { fade: 0.6, kept: 0.7, rise: 0.5 },
  scale : 0.45
}
/**
 * Each pass's two half swaths as its network's plate projects them, under the
 * pass, projected once for each and cut last to the window a drawing showed.
 */
const PROJECTED = new WeakMap<Flight, Halves>()

/**
 * A playhead flying the satellite the site's scenes draw over the cycle's
 * ruler in place of its bar, its two half swaths opening beneath it onto the
 * rule and lighting across the plate as each pass flies, drawn as `craft`
 * sets it. Where `kept`, the swaths each pass lights stay on the plate until
 * the cycle closes, and `paint` names the class, after `tm-cycle-`, under
 * which the cycle's sheets color the swaths and the craft's own, apart from
 * the passes' pins.
 */
export class Aloft {
  readonly craft : Craft
  readonly kept  : boolean
  readonly paint : 'inked' | 'october' | 'ways'

  constructor(kept: boolean, paint: Aloft['paint'], craft: Craft = CRAFT) {
    this.craft = craft
    this.kept  = kept
    this.paint = paint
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
   * How `flight`'s two half swaths stand lit across the plate's window at the
   * moment `cycle`, or nothing where they stand unlit. They rise over the
   * craft's `lit.rise` days from when the pass's lines set off, stand lit
   * until its last ring lands, and fade over `lit.fade` days, where kept
   * swaths fade their edges whole and the area between down to `lit.kept` of
   * its light, which it holds until the cycle's close carries it off with the
   * rings.
   */
  lit(cycle: Cycle, flight: Flight, { fan: { lead, spread } }: schemas.Settling): Lit | undefined {
    const { lit } = this.craft
    const flown = cycle.flown(flight, this.kept ? 0 : spread + lit.fade)
    const shown = smoothstep((flown + lead) / lit.rise) * (this.kept ? 1 - cycle.leave : 1)
    const stays = 1 - smoothstep((flown - spread) / lit.fade)
    const wash  = shown * (this.kept ? lit.kept + (1 - lit.kept) * stays : stays)
    return wash > 0 ? { edges: shown * stays, wash: wash } : undefined
  }

  /**
   * The two half swaths of each pass the craft flies over, as they stand lit
   * across the part of `network`'s plate a drawing shows, from `top` down
   * `height`, at the moment `cycle`,
   * each pass's under the way it flies and all of them under the paint.
   */
  swaths(network: Network, shown: Shown, cycle: Cycle, spec: schemas.Settling): string {
    const lit = network.flights.flatMap(flight => {
      const stands = this.lit(cycle, flight, spec)
      if (!stands) return []
      const halves = swept(flight, network.plate, shown).map(({ edges, wash }) =>
        svg.el('path', { class: 'tm-cycle-light', d: wash, opacity: svg.fixed(stands.wash, 3) })
        + svg.el('path', { class: 'tm-cycle-edge', d: edges, opacity: svg.fixed(stands.edges, 3) }))
      return [svg.el('g', { class: `tm-cycle-${flight.way}` }, halves)]
    })
    return lit.length > 0 ? svg.el('g', { class: `tm-cycle-${this.paint}` }, lit) : ''
  }
}

/**
 * Every playhead flying the craft, under the name a take goes by. The `inked`
 * light their swaths a step of the passes' paint deeper, the `ways` light them
 * in a hue of their pass's way, which rings its pin, and the `builds` light
 * them in october and keep them, building the cycle's coverage up until it
 * closes.
 */
export const PLAYHEADS = {
  builds : new Aloft(true, 'october'),
  inked  : new Aloft(false, 'inked'),
  ways   : new Aloft(false, 'ways')
} as const

/**
 * `flight`'s two half swaths over the part of `plate` a drawing shows, from
 * `top` down `height`, each as its two edges and the area between them cut to
 * that part, or nothing where the part misses it. The cut stands until a
 * drawing shows another part.
 */
export function swept(flight: Flight, plate: Plate, { height, top }: Shown): Swept[] {
  const halves = halvesOf(flight, plate)
  if (halves.cut?.height === height && halves.cut.top === top) return halves.cut.swept
  const [west, east] = halves.across
  const cut          = geoPath({ stream: geoClipRectangle(west, top, east, top + height) }).digits(1)
  const lit          = halves.rings.flatMap(({ edges, wash }) => {
    const [lined, washed] = [cut(edges), cut(wash)]
    return lined && washed ? [{ edges: lined, wash: washed }] : []
  })
  halves.cut = { height: height, swept: lit, top: top }
  return lit
}

/**
 * `flight`'s two half swaths as `plate` projects them, projected once for each
 * pass.
 */
function halvesOf(flight: Flight, plate: Plate): Halves {
  const known = PROJECTED.get(flight)
  if (known) return known
  const outlines = schedule.HALVES.get(flight.number)!
    .map(outline => outline.map(point => plate.project(point).slice()))
  const across   = outlines.flat().map(([x]) => x!)
  const halves: Halves = {
    across : [Math.min(...across), Math.max(...across)],
    rings  : outlines.map(outline => {
      const ring = [...outline, outline[0]!]
      return {
        edges : { coordinates: ring, type: 'LineString' },
        wash  : { coordinates: [ring], type: 'Polygon' }
      }
    })
  }
  PROJECTED.set(flight, halves)
  return halves
}
