import { describe, expect, it, vi } from 'vitest'

import { READING }        from '../../../../../docs/.vitepress/lib/shared/offset/rungs.ts'
import { MARKED, meters } from '../../../../../docs/.vitepress/lib/shared/offset/schemas.ts'
import { offset }         from '../../../../../docs/.vitepress/lib/shared/visual-cards/drawings/catalog.ts'
import { contextOf }      from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'
import { KIT }            from '../../../common/preview/preview.ts'

describe('the offset’s card', () => {
  it('sets the catalog’s mark and heights beside the reading it carries onto NAVD 88', () => {
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    offset([0, 0, 800, 600], context)
    expect(words.mock.calls.map(([content]) => content)).toStrictEqual(expect.arrayContaining([
      MARKED.mark,
      meters(MARKED.offset.meters),
      meters(MARKED.vdatum!.meters),
      meters(READING),
      meters(READING + MARKED.offset.meters)
    ]))
  })
})
