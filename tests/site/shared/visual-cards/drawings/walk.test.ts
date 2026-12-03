import { describe, expect, it, vi } from 'vitest'

import { ENTRIES, KEYS, PIECES }   from '@tidemark/kit/pieces'
import { walk }                    from '../../../../../docs/.vitepress/lib/shared/visual-cards/drawings/walk.ts'
import { contextOf }               from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'
import { attributeOf, elementsIn } from '../../../common/harness/markup.ts'
import { KIT }                     from '../../../common/preview/preview.ts'

describe('the kit’s card', () => {
  const context = contextOf(KIT)
  const words   = vi.spyOn(context.letters, 'words')
  const dots    = elementsIn(walk([0, 0, 800, 600], context)).filter(one => one.node.tag === 'circle')
  const fills   = dots.map(one => attributeOf(one.node, 'fill'))
  const said    = words.mock.calls.map(([content]) => content)

  it('sets the count of the kit’s pieces large over the entries it falls in', () => {
    expect(said).toStrictEqual(expect.arrayContaining([String(PIECES.length), `In ${KEYS.length} entries`]))
  })

  it('draws one dot for each piece the kit lists, under its entry’s name', () => {
    expect([dots.length, said])
      .toStrictEqual([PIECES.length, expect.arrayContaining(KEYS.map(entry => ENTRIES[entry].name))])
  })

  it('opens the walk on the first piece’s name and use, its dot the one filled', () => {
    expect([said, fills[0], new Set(fills.slice(1))])
      .toStrictEqual([expect.arrayContaining([PIECES[0]!.name, PIECES[0]!.use]), expect.not.stringMatching(/^none$/u), new Set(['none'])])
  })
})
