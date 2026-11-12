// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { type State, states }    from '../../../../../classroom/presentations/1.0/slides/reductions.ts'
import { SLIDES }                from '../../../../../classroom/presentations/1.0/slides/slides.ts'
import { COUNT }                 from '../../../../../classroom/presentations/stage/type.ts'
import { staged, staging, test } from '../../../common/presentations/stage.ts'

/**
 * The count the readout ends `beat` on for `state`, the samples within reach
 * on the first two beats and the usable ones on the third.
 */
const counted = (state: State, beat: number): string =>
  COUNT.format(beat <= 1 ? state.within.size : state.usable.size)

describe('slide 6’s readout', () => {
  test(
    'stands on the count each of the first three beats keeps once every sample the beat takes away has gone',
    () => {
      staging()
      const { slide } = SLIDES.find(entry => entry.slide.name === 'From a Pass to One Height')!
      const scene     = staged(slide)
      const figure    = scene.svg.querySelector('.tk-title.tk-end')!
      const shown     = [0, 1, 2].map(beat => {
        scene.go(beat, true)
        vi.advanceTimersToNextFrame()
        return figure.textContent!
      })
      expect(shown).toStrictEqual(states().slice(0, 3).map(counted))
    }
  )

  test('names on its third beat the samples out to sea of the coastline', () => {
    staging()
    const scene = staged(SLIDES.find(entry => entry.slide.name === 'From a Pass to One Height')!.slide)
    scene.go(2, true)
    vi.advanceTimersToNextFrame()
    expect(scene.svg.querySelector('.tk-small.tk-end')!.textContent).toBe('usable, out to sea of the coastline')
  })
})
