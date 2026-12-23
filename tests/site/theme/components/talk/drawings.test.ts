// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import { drawings } from '../../../../../docs/.vitepress/theme/components/talk/drawings.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'

/** The slides whose voice rings have been asked for. */
const asked = vi.hoisted((): number[] => [])

vi.mock('../../../../../docs/.vitepress/theme/components/talk/recorded-rings.ts', () => ({
  ringsOf: (index: number) => {
    asked.push(index)
    return Promise.resolve([])
  }
}))

describe('the talk page’s drawings', () => {
  it('names a slide the talk has no drawing of', () => {
    expect(() => drawings.at(SLIDES.length)).toThrow(`Slide ${SLIDES.length + 1} is not loaded`)
  })

  it.each(SLIDES.map(({ name }, index) => ({ index, name })))(
    'draws $name, and the change into it, as the step-through does',
    async ({ index }) => {
      await drawings.near(index)
      const { slide, take } = drawings.at(index)
      const gap = GAPS[index - 1]
      expect(slide).toBe(SLIDES[index]!.slide)
      expect([take?.name, take?.duration, take?.cue]).toStrictEqual([gap?.name, gap?.duration, gap?.cue])
      expect(drawings.near(index)).toBeUndefined()
      // The first slide loads with the player, so the one after it is the first asked for.
      expect(asked).toContain(Math.max(index, 1))
    }
  )
})
