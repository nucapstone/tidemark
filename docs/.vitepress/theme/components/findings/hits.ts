import { cubicOut }                                                        from '@tidemark/kit/drawing'
import { transition, usePreferredReducedMotion, useTransition }            from '@vueuse/core'
import { type Ref, computed, onScopeDispose, shallowReadonly, shallowRef } from 'vue'

import * as records from '../../../lib/shared/findings/records.ts'

/**
 * Where the hits on a target stand, how they grow to another gauge's, and how
 * they settle on the one they open at.
 */
export interface Hits {
  readonly grow   : (gauge: records.Gauge) => void
  readonly settle : () => void
  readonly shown  : Readonly<Ref<records.Departures>>
}

/**
 * How long a record takes to grow to its length and how long hits take to glide
 * to another gauge's, in milliseconds, with the share of the growth over which
 * the hits leave where they stood for the record's own path.
 */
const PACE = { glide: 700, grow: 1300, leave: 0.34 } as const

/**
 * The hits a gauge lays beneath those of the one picked, gliding from one gauge
 * to the next and landing at once where none stood before.
 */
export function useGhost(gauge: Ref<records.Gauge | null>): Readonly<Ref<records.Departures | null>> {
  const motion = usePreferredReducedMotion()
  return useTransition<records.Departures | null>(gauge, {
    disabled      : computed(() => motion.value === 'reduce'),
    duration      : PACE.glide,
    easing        : cubicOut,
    interpolation : (from, to, share) => from && to ? records.mixed(from, to, share) : to
  })
}

/**
 * The hits on a target opening at `gauge`, always leaving from where they
 * stand, each record growing from the shortest to its own length, and landing
 * at once for a reader who prefers reduced motion.
 */
export function useHits(gauge: records.Gauge): Hits {
  const motion = usePreferredReducedMotion()
  const shown  = shallowRef<records.Departures>(gauge)
  let   run    = 0
  const travel = (
    to   : records.Gauge,
    path : (from: records.Departures, share: number) => records.Departures
  ): void => {
    run += 1
    const own = run
    if (motion.value === 'reduce') {
      shown.value = to
      return
    }
    void transition<records.Departures>(shown, shown.value, to, {
      abort         : () => own !== run,
      duration      : PACE.grow,
      interpolation : (from, _, share) => path(from, share)
    })
  }
  onScopeDispose(() => { run += 1 })
  return {
    grow   : to => {
      travel(to, (from, share) =>
        records.mixed(from, records.settledAt(to, share), cubicOut(share / PACE.leave)))
    },
    settle : () => { travel(gauge, (_, share) => records.settledAt(gauge, cubicOut(share))) },
    shown  : shallowReadonly(shown)
  }
}
