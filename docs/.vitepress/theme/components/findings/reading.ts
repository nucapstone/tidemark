import { Lighting } from '@tidemark/kit/chrome'
import { Choice }   from '@tidemark/kit/controls'
import * as vue     from 'vue'

import * as tides                                 from '../../../lib/shared/findings/tides.ts'
import { type Clock, MODES, type Mode, useClock } from './clock.ts'
import { useTier }                                from './tidal.tsx'

/**
 * What a reader sets on the tide at a station, its clock, the constituent they
 * light, and the station they pick, beside the column its figure is set out
 * in.
 */
export interface Reading extends ReturnType<typeof useTier> {
  readonly clock    : Clock
  readonly lighting : Lighting<tides.Wave>
  readonly modes    : Choice<Mode>
  readonly station  : vue.Ref<string>
  readonly stations : Choice<string>
}

/**
 * The reading a figure opens on, the first station down the coast with its
 * clock turning.
 */
export function useReading(): Reading {
  const tier    = useTier()
  const clock   = useClock(tier.box)
  const station = vue.ref(tides.STATIONS[0]!)
  return {
    ...tier,
    clock    : clock,
    lighting : new Lighting<tides.Wave>(tides.WAVES),
    modes    : new Choice(clock.mode, MODES),
    station  : station,
    stations : new Choice(station, tides.STATIONS)
  }
}
