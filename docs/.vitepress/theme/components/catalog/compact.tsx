import { defineComponent, watch } from 'vue'

import { placeOf }    from '../../../lib/shared/catalog/catalog.ts'
import { RingCard }   from './card.tsx'
import { Inspection } from './inspection.ts'

/**
 * A gauge a reader holds, by its key in the catalog and the place it stands.
 */
export interface HeldGauge {
  gauge : string
  place : string
}

/**
 * The Station Catalog's card at its compact size, for a frame smaller than a
 * page's column, which says which gauge a reader holds, and where it stands,
 * each time a reader holds one.
 */
export const CompactCatalog = defineComponent({
  name  : 'CompactCatalog',
  emits : { held: (held: HeldGauge) => held.gauge.length > 0 },

  setup(_, { emit }) {
    const inspection = new Inspection()
    watch(inspection.pinned, gauge => { if (gauge) emit('held', { gauge, place: placeOf(gauge) }) })
    return () => <RingCard compact={true} inspection={inspection} />
  }
})
