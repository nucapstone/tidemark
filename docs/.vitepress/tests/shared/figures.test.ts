import { expect, it } from 'vitest'

import { FIGURES }    from '../../lib/config/figures.ts'
import { standalone } from '../../lib/shared/paint.ts'

// The snapshot is the committed file, so `mise figures` writes what a page embeds.
it.for(Object.entries(FIGURES))('writes %s as the file its page embeds', async ([name, draw]) => {
  await expect(standalone(draw())).toMatchFileSnapshot(`../../../pages/figures/${name}.svg`)
})
