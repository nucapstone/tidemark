// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { type State, states }    from '../../../../../classroom/presentations/1.0/slides/reductions.ts'
import { SLIDES }                from '../../../../../classroom/presentations/1.0/slides/slides.ts'
import { COUNT }                 from '../../../../../classroom/presentations/stage/type.ts'
import { after }                 from '../../../common/mounting.ts'
import { staged, staging, test } from '../../../common/stage.ts'

/**
 * The time a test reading every state takes, since each state bootstraps its
 * uncertainties, which runs past the default five seconds under coverage.
 */
const BOOTSTRAPPED = { timeout: 30_000 }

/**
 * The count the readout ends `beat` on for `state`, the samples within reach
 * on the first two beats and the usable ones on the third.
 */
const counted = (state: State, beat: number): string =>
  COUNT.format(beat <= 1 ? state.within.size : state.usable.size)

describe('slide 6’s readout', () => {
  test(
    'stands on the count each of the first three beats keeps once every sample the beat takes away has gone',
    BOOTSTRAPPED,
    async () => {
      staging()
      const { slide } = SLIDES.find(entry => entry.slide.name === 'From a Pass to One Height')!
      const scene     = staged(slide)
      const figure    = scene.svg.querySelector('.tk-title.tk-end')!
      const shown     = await [0, 1, 2].reduce(async (done: Promise<string[]>, beat) => {
        const seen = await done
        scene.go(beat, true)
        await after(100)
        return [...seen, figure.textContent!]
      }, Promise.resolve([]))
      expect(shown).toStrictEqual(states().slice(0, 3).map(counted))
    }
  )
})
