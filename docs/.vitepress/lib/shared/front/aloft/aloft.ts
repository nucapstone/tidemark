import * as svg from '@tidemark/kit/drawing'

import { BEAM, type Swath } from '../../drawing/schemas.ts'
import type { Cycle }       from '../cycle/cycle.ts'
import type { Flight }      from '../cycle/flight.ts'
import type { Lighting }    from '../cycle/frame.ts'
import type { Named }       from '../cycle/plate.ts'
import { satellite }        from './craft.ts'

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
 * A playhead flying the satellite the site's scenes draw over the cycle's
 * ruler in place of its bar, its two half swaths opening beneath it onto the
 * rule, and each pass's two half swaths drawn over the coast as the pass
 * flies, in the way each take of it sets. `paint` names the class, after
 * `tm-cycle-`, under which the cycle's sheets color the half swaths and the
 * craft's own, apart from the passes' pins.
 */
export abstract class Aloft {
  abstract readonly paint: 'grid'
  readonly craft: Craft

  constructor(craft: Craft = CRAFT) {
    this.craft = craft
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
   * Gathers `marks` under the take's paint.
   */
  painted(marks: readonly string[]): string {
    return svg.el('g', { class: `tm-cycle-${this.paint}` }, marks)
  }

  /**
   * Gathers `flight`'s `marks` under the way it flies and its number.
   */
  passed(flight: Flight, marks: readonly string[]): string {
    return svg.el('g', { 'class': `tm-cycle-${flight.way}`, 'data-pass': flight.number }, marks)
  }

  /**
   * Each pass's two half swaths over the coast at one moment, drawn across the
   * part of the plate a drawing shows, under the paint and inside the ids
   * `names` gives the drawing.
   */
  abstract swaths(lighting: Lighting, names: Named): string
}

