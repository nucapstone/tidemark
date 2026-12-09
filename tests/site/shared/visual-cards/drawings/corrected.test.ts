import { describe, expect, it, vi } from 'vitest'

import * as tried      from '../../../../../docs/.vitepress/lib/shared/findings/corrections.ts'
import { corrections } from '../../../../../docs/.vitepress/lib/shared/visual-cards/drawings/corrected.ts'
import { contextOf }   from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'
import { KIT }         from '../../../common/preview/preview.ts'

describe('the Corrections That Did Not Hold card', () => {
  it('counts in its caption every correction it draws a disc for', () => {
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    const drawn   = corrections([0, 0, 800, 600], context)
    const discs   = drawn.match(/<circle/gu)?.length
    expect(discs).toBe(tried.counts().all)
    expect(words.mock.calls.map(([content]) => content))
      .toContain(`${discs} corrections, ${tried.counts().failed} failed`)
  })
})
