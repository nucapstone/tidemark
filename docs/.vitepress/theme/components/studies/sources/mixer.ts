import { Grip } from '@tidemark/kit/controls'
import { computed, reactive, shallowRef } from 'vue'

import { FOCUSES, type Focus } from '../../../../lib/shared/drawing/paint.ts'
import { shareAcross } from '../../../shared/drawn.tsx'

/**
 * The four faders and the source held: how far each source is raised, between
 * none and all of its share, the water raised half way at first, and a grip
 * on each fader's track that holds its source as it moves.
 */
export class Mixer {
  readonly held   = shallowRef<Focus>('water')
  readonly levels = reactive<Record<Focus, number>>({ gauge: 0, height: 0, satellite: 0, water: 0.5 })
  readonly tracks = new Map<Focus, HTMLElement>()
  readonly grips  : Readonly<Record<Focus, Grip>>

  constructor() {
    this.grips = Object.fromEntries(FOCUSES.map(focus => [focus, new Grip(computed({
      get : () => this.levels[focus],
      set : value => {
        this.levels[focus] = value
        this.held.value    = focus
      }
    }), {
      fromPointer : event => shareAcross(this.tracks.get(focus)!, event),
      label       : `How far the ${focus} source is raised`,
      max         : 1,
      min         : 0,
      pans        : true,
      step        : 0.1,
      valueText   : value => `${Math.round(value * 100)} percent of its share`
    })])) as Record<Focus, Grip>
  }
}
