import { describe, expect, it, vi } from 'vitest'

import { swath }     from '../../../../lib/shared/visual-cards/drawings/pass.ts'
import { contextOf } from '../../../../lib/shared/visual-cards/frame/kit.ts'
import { KIT }       from '../../../common/preview/preview.ts'

describe('the swath’s card', () => {
  it('sets the pass most gauges share, and how many read its shape', () => {
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    swath([0, 0, 800, 600], context)
    expect(words.mock.calls.map(([content]) => content)).toStrictEqual(expect.arrayContaining(['313', 'One pass, one shape', '16 gauges read it']))
  })

  it('ends the shape’s edge on the error at each outer edge, 150 pixels to one unit off the water at 212', () => {
    const edges = swath([0, 0, 800, 600], contextOf(KIT)).match(/<path[^>]*stroke-width="2\.4"[^>]*>/gu)!.join('')
    expect(edges).toContain('20 317')
    expect(edges).toContain('780 219.5')
  })
})
