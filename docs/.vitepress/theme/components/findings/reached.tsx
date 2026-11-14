import { WORDS }                       from '@tidemark/kit/chrome'
import { type VNode, defineComponent } from 'vue'

import { LANES }       from '../../../lib/shared/findings/coverage.ts'
import { PageFilter }  from './filter.tsx'
import type { Roster } from './plate.tsx'

/**
 * The places the coverage page's filter draws on its map, every place a
 * pass reaches.
 */
const REACHED: Roster = {
  gauges : LANES.map(({ anchor, place }) => ({
    anchor, name: place.title, station: place.station, where: { latitude: place.latitude, longitude: place.longitude }
  })),
  key: 'lanes'
}

/**
 * The coverage page's filter, the page's key at the window's corner over
 * every place a pass reaches.
 */
export const LanesFilter = defineComponent({
  name  : 'LanesFilter',
  slots : WORDS,

  setup(_, { slots }) {
    return (): VNode => <PageFilter roster={REACHED}>{{ default: slots.default }}</PageFilter>
  }
})
