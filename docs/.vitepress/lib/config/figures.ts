import * as drawings             from '../shared/drawing/drawings.ts'
import { type Drawing, FOCUSES } from '../shared/drawing/paint.ts'
import { networkCycle }          from '../shared/front/cycle/rest.ts'
import { networkAtRest }         from '../shared/schedule/network.ts'

/**
 * Each drawing a page embeds, under the name it is committed as, which both
 * `mise draw` and the renderer draw from.
 */
export const FIGURES: Readonly<Record<string, () => Drawing>> = {
  error_sources   : drawings.coastSection,
  measurement_sum : drawings.measurementChain,
  network_cycle   : networkCycle,
  network_map     : networkAtRest,
  ...Object.fromEntries(FOCUSES.map(focus => [`error_${focus}`, () => drawings.errorFrame(focus)]))
}
