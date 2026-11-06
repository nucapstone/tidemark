import { expect, it } from 'vitest'

import { SOUNDINGS } from '../../../lib/shared/front/aloft/terrain.ts'
import { Network }   from '../../../lib/shared/front/cycle/network.ts'
import { served }    from '../../../lib/shared/reel/terrain.ts'
import { COMMITTED } from '../../common/drawing/drawn.ts'

// The snapshot is the committed file, so `mise draw` writes what a page embeds.
it.for(Object.entries(COMMITTED))('writes %s as the file its page embeds', async ([name, { file }]) => {
  await expect(file).toMatchFileSnapshot(`../../../../pages/figures/${name}.svg`)
})

it('writes the terrain’s levels as the file the site serves', async () => {
  await expect(served(SOUNDINGS, new Network().plate))
    .toMatchFileSnapshot(`../../../../public${SOUNDINGS.file}`)
})
