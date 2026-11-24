import { Lighting, Reach } from '@tidemark/kit/chrome'
import * as vue            from 'vue'

import * as records         from '../../../lib/shared/findings/records.ts'
import { WAVES, type Wave } from '../../../lib/shared/findings/tides.ts'
import * as hits            from './hits.ts'
import { useTier }          from './tidal.tsx'

/**
 * What a reader picks, points at, and lights on the targets of the short
 * records, where the hits on each stand, and the column the figure is set out
 * in.
 */
export interface Aim extends ReturnType<typeof useTier> {
  readonly ghost    : Readonly<vue.Ref<records.Departures | null>>
  readonly large    : hits.Hits
  readonly lighting : Lighting<Wave>
  readonly pointed  : vue.ComputedRef<records.Gauge | null>
  readonly reach    : Reach<records.Gauge>
  readonly small    : readonly hits.Hits[]
}

/**
 * The days of record the gauge a figure opens on runs past.
 */
const OPENS = 200

/**
 * The aim a figure opens on, the hits of every gauge settling from the shortest
 * record as it is mounted and those of the one picked growing as a reader picks
 * another.
 */
export function useAim(): Aim {
  const reach   = new Reach(vue.shallowRef(records.GAUGES.find(gauge => gauge.days > OPENS)!))
  const pointed = vue.computed(() => reach.shown.value === reach.picked.value ? null : reach.shown.value)
  const large   = hits.useHits(reach.picked.value)
  const small   = records.GAUGES.map(hits.useHits)
  vue.watch(reach.picked, large.grow)
  vue.onMounted(() => { for (const each of [large, ...small]) each.settle() })
  return {
    ...useTier(),
    ghost    : hits.useGhost(pointed),
    large    : large,
    lighting : new Lighting(WAVES),
    pointed  : pointed,
    reach    : reach,
    small    : small
  }
}
