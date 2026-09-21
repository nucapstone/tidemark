import * as drawings from '../shared/drawings.ts'
import { FOCUSES }   from '../shared/paint.ts'

/**
 * Each drawing a page embeds, under the name it is committed as. One record
 * serves both readers, in that `mise figures` writes the committed file from
 * it and the renderer draws the same drawing into the page from it.
 *
 * The details are read from the error sources themselves, so a fifth source
 * reaches the site with its drawing rather than without one.
 */
export const FIGURES: Readonly<Record<string, () => string>> = {
  error_sources   : drawings.coastSection,
  measurement_sum : drawings.measurementChain,
  ...Object.fromEntries(FOCUSES.map(focus => [`error_${focus}`, () => drawings.errorFrame(focus)]))
}
