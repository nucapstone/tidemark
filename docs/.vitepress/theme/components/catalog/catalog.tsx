import { WORDS, everyValue }          from '@tidemark/kit/chrome'
import { defineComponent, onMounted } from 'vue'

import { STATIONS }   from '../../../lib/shared/gauges/map/stations.ts'
import { RingCard }   from './card.tsx'
import { Inspection } from './inspection.ts'
import { Ledger }     from './ledger.tsx'

/**
 * The Station Catalog's figure, its ledger of every column over the card that
 * sets the picked column out across the gauges, the two reading one
 * inspection, so a column picked in the ledger opens in the card and a gauge
 * pointed at on the card's chart reads out across the ledger. The table of
 * the columns the figure stands over stays folded shut beneath it. A page
 * opened with a gauge named under `gauge` in its address opens with that
 * gauge held.
 */
export const StationCatalog = defineComponent({
  name  : 'StationCatalog',
  slots : WORDS,

  setup(_, { slots }) {
    const inspection = new Inspection()
    onMounted(() => {
      const named = new URLSearchParams(location.search).get('gauge')
      if (STATIONS.some(station => station.station === named)) inspection.pinned.value = named
    })
    return () => (
      <figure class='mx-0 mt-22 mb-6 grid grid-cols-1 gap-22'>
        <Ledger inspection={inspection} />
        <RingCard inspection={inspection} />
        {everyValue(slots.default)}
      </figure>
    )
  }
})
