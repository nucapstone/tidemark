import { defineComponent, h } from 'vue'

import { RingCard }   from './card.ts'
import { Inspection } from './inspection.ts'
import { Ledger }     from './ledger.ts'

/**
 * The Station Catalog's figure, its ledger of every column over the card that
 * sets the picked column out across the gauges, the two reading one
 * inspection, so a column picked in the ledger opens in the card and a gauge
 * pointed at on the card's chart reads out across the ledger.
 */
export const StationCatalog = defineComponent({
  name: 'StationCatalog',

  setup() {
    const inspection = new Inspection()
    return () => h('figure', { class: 'tm-catalog' }, [h(Ledger, { inspection }), h(RingCard, { inspection })])
  }
})
