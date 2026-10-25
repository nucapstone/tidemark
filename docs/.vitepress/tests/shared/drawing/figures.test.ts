import { expect, it } from 'vitest'

import { COMMITTED } from '../../common/drawing/drawn.ts'

// The snapshot is the committed file, so `mise draw` writes what a page embeds.
it.for(Object.entries(COMMITTED))('writes %s as the file its page embeds', async ([name, { file }]) => {
  await expect(file).toMatchFileSnapshot(`../../../../pages/figures/${name}.svg`)
})
