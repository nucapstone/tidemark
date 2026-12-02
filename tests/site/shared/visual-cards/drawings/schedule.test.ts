import { describe, expect, it, vi } from 'vitest'

import { lattice }   from '../../../../../docs/.vitepress/lib/shared/visual-cards/drawings/schedule.ts'
import { contextOf } from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'
import { KIT }       from '../../../common/preview/preview.ts'

describe('the lattice’s card', () => {
  it('sets the one pass of the place it opens on, and what that pass reaches', () => {
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    lattice([0, 0, 800, 600], context)
    expect(words.mock.calls.map(([content]) => content)).toStrictEqual(expect.arrayContaining(['285', 'Crosses no anchor', 'Machias’s one pass']))
  })

  it('draws a walk to each anchor one shared pass away, beside the key’s', () => {
    const context = contextOf(KIT)
    const walks   = lattice([0, 0, 800, 600], context).match(/<path[^>]*>/gu)!
      .filter(path => path.includes(`stroke="${context.pen.pass}"`))
      .filter(path => path.includes('stroke-width="3"'))
    expect(walks).toHaveLength(4)
  })
})
