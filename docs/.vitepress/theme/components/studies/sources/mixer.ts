import { Slider, Tabs } from '@tidemark/kit/controls'
import { computed, reactive, shallowRef } from 'vue'

import { FOCUSES, type Focus } from '../../../../lib/shared/drawing/paint.ts'

/**
 * The four faders and the source held: how far each source is raised, between
 * none and all of its share, the water raised half way at first, a slider on
 * each fader's track that holds its source as it moves, and a tab strip over
 * the four sources.
 */
export class Mixer {
  readonly held    = shallowRef<Focus>('water')
  readonly levels  = reactive<Record<Focus, number>>({ gauge: 0, height: 0, satellite: 0, water: 0.5 })
  readonly sliders : Readonly<Record<Focus, Slider>>
  readonly tabs    : Tabs

  constructor() {
    this.tabs = new Tabs(computed({
      get : () => this.held.value,
      set : value => { if (value) this.held.value = value as Focus }
    }), { label: 'Error sources', orientation: 'vertical' })
    this.sliders = Object.fromEntries(FOCUSES.map(focus => [focus, new Slider(computed({
      get : () => this.levels[focus],
      set : value => {
        this.levels[focus] = value
        this.held.value    = focus
      }
    }), {
      label     : `How far the ${focus} source is raised`,
      max       : 1,
      min       : 0,
      pans      : true,
      step      : 0.1,
      valueText : value => `${Math.round(value * 100)} percent of its share`
    })])) as Record<Focus, Slider>
  }
}
