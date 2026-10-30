import * as svg from '@tidemark/kit/drawing'

import { type Lighting, between } from '../cycle/frame.ts'
import { Lit }                    from './lit.ts'

/**
 * How the hatch take ticks a half swath's edges: a tick every `gap` of the
 * plate's units along the track, reaching `reach` of the way across the half
 * swath.
 */
interface Hatching {
  gap   : number
  reach : number
}

export const HATCHING: Hatching = { gap: 6, reach: 0.08 }

/**
 * A take whose craft draws each pass's two half swaths over the coast as a map
 * draws the edge of an area: each edge a pen line, hatched along its inside by
 * ticks, so the half swath's middle stays open over the coast and the gap at
 * nadir stays open on the dashed track. The ticks stand on whole steps from
 * the track's start, so a tick stands still as a drawing shows more or less of
 * the plate, and the fan reaches from the pass's pin to each place it covers.
 */
export class Hatched extends Lit {
  readonly hatching : Hatching
  readonly paint    = 'hatch'

  constructor(hatching: Hatching = HATCHING) {
    super()
    this.hatching = hatching
  }

  swaths(lighting: Lighting): string {
    const { gap, reach } = this.hatching
    return this.painted(this.lighted(lighting, (_, ground, enter, leave) => {
      const ticks = ground.rows(enter, leave, gap)
        .flatMap(([inner, outer]) => [[inner, outer], [outer, inner]] as const)
        .map(([from, to]) => svg.trail([from, between(from, to, reach)])).join(' ')
      const edges = ground.edges(enter, leave).flat().map(edge => svg.trail(edge)).join(' ')
      return [
        svg.el('path', { class: 'tm-cycle-hatching', d: ticks }),
        svg.el('path', { class: 'tm-cycle-rim', d: edges })
      ]
    }))
  }
}
