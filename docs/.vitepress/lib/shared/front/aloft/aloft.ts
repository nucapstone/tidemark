import * as svg from '@tidemark/kit/drawing'

import { BEAM, type Swath } from '../../drawing/schemas.ts'
import type { Cycle }       from '../cycle/cycle.ts'
import { satellite }        from './craft.ts'
import { Light }            from './light.ts'
import { SOUNDINGS }        from './terrain.ts'

/**
 * The craft that flies along the ruler, the satellite the site's scenes draw,
 * at `scale` of their size, the rule's days running `inset` in from each end so
 * the craft stays inside the ruler at either end. It holds a lane `lane` high
 * above the ruler's marks, its two half swaths opening onto the rule beneath it
 * as the scenes' `beam` scaled with it.
 */
interface Craft {
  beam  : Swath
  inset : number
  lane  : number
  scale : number
}

export const CRAFT: Craft = { beam: BEAM, inset: 32, lane: 40, scale: 0.45 }

/**
 * The craft flying the cycle's ruler, the satellite the site's scenes draw with
 * its two half swaths opening onto the rule beneath it, beside the `light` each
 * pass lays on the plate and the `terrain` beneath that light.
 */
export class Aloft {
  readonly craft   = CRAFT
  readonly light   : Light
  readonly terrain = SOUNDINGS

  constructor(light: Light = new Light()) {
    this.light = light
  }

  /**
   * The craft at `x` along the ruler, in the middle of its lane, its two half
   * swaths opening onto the ruler's rule `rule` down, under the way the pass
   * flying flies.
   */
  head(x: number, cycle: Cycle, rule: number): string {
    const { beam, lane, scale } = this.craft
    const high                  = -lane / 2
    return svg.el('g', { class: cycle.flying.hue }, [
      satellite([x, high], scale, { down: rule - high, spec: beam })
    ])
  }
}
