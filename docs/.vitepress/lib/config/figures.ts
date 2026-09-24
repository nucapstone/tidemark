import * as drawings             from '../shared/drawings.ts'
import { type Drawing, FOCUSES } from '../shared/paint.ts'

/**
 * Each drawing a page embeds, under the name it is committed as, which both
 * `mise figures` and the renderer draw from.
 */
export const FIGURES: Readonly<Record<string, () => Drawing>> = {
  error_sources   : drawings.coastSection,
  measurement_sum : drawings.measurementChain,
  ...Object.fromEntries(FOCUSES.map(focus => [`error_${focus}`, () => drawings.errorFrame(focus)]))
}
