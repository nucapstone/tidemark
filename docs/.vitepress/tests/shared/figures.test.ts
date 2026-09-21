import { expect, it } from 'vitest'

import { coastSection, errorFrame, measurementChain } from '../../lib/shared/drawings.ts'
import { FOCUSES, standalone }                        from '../../lib/shared/paint.ts'

/** Each drawing a page embeds, under the name it is committed as. */
const FIGURES: Readonly<Record<string, () => string>> = {
  error_sources    : coastSection,
  measurement_sum  : measurementChain,
  ...Object.fromEntries(FOCUSES.map(focus => [`error_${focus}`, () => errorFrame(focus)]))
}

// The snapshot is the committed file, so `mise figures` writes what a page embeds.
it.for(Object.entries(FIGURES))('writes %s as the file its page embeds', async ([name, draw]) => {
  await expect(standalone(draw())).toMatchFileSnapshot(`../../../pages/figures/${name}.svg`)
})
