import { Reach } from '@tidemark/kit/chrome'
import { computed, ref } from 'vue'

import type { Place } from '../../../../lib/shared/schedule/schedule.ts'
import * as net from '../../../../lib/shared/schedule/reach.ts'

/**
 * What a reader holds, a place by its key or a pass by its number.
 */
type Held = number | string

/**
 * The fills of a place's dot in a pass's column: an anchor, an anchor one
 * shared pass further, the place held, a target the held passes cover, a
 * place on the passes one step on, and every other.
 */
export const DOT = {
  anchor : 'fill-celadon-shown',
  far    : 'fill-raised stroke-celadon-text stroke-1.5 dash-dotted',
  held   : 'fill-apricot-shown',
  next   : 'fill-ube-shown',
  on     : 'fill-toronto-shown',
  rest   : 'fill-muted-shown'
} as const

/**
 * What the reader holds in the lattice, the place a target opens on at first,
 * and what that place reaches.
 */
export class Holding {
  readonly reach   = new Reach<Held>(ref<Held>(net.OPENING.station))
  readonly reached = computed(() => typeof this.reach.shown.value === 'string' ? net.reachedOf(net.placeAt(this.reach.shown.value)) : null)

  /** The pass held, where the reader holds one. */
  get pass(): number | null {
    const held = this.reach.shown.value
    return typeof held === 'number' ? held : null
  }

  /** How the dot of `place` in the column of `number` is drawn. */
  dotOf(place: Place, number: number): keyof typeof DOT {
    const now = this.reached.value
    if (!now) {
      if (number !== this.pass) return 'rest'
      return net.isAnchor(place) ? 'anchor' : 'on'
    }
    if (place === now.place) return 'held'
    if (now.passes.includes(number)) return net.isAnchor(place) ? 'anchor' : 'on'
    if (now.onward.includes(number)) return net.isAnchor(place) && now.far.some(route => route.anchor === place) ? 'far' : 'next'
    return 'rest'
  }

  /** The name and the sentence beneath the drawing, for the place or the pass held. */
  get words(): readonly [string, string] {
    const now = this.reached.value
    if (!now) return [`Pass ${String(this.pass)}`, net.passSaid(this.pass!)]
    return [`${now.place.title}${now.alone ? ', one pass number alone' : ''}`, net.said(now)]
  }
}
