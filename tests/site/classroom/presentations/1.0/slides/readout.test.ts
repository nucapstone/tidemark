// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { type State, states }    from '../../../../../../docs/classroom/presentations/1.0/slides/reductions.ts'
import { SLIDES }                from '../../../../../../docs/classroom/presentations/1.0/slides/slides.ts'
import { COUNT }                 from '../../../../../../docs/classroom/presentations/stage/type.ts'
import { staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The count the readout ends `beat` on for `state`, the samples within reach
 * on the first two beats and the usable ones on the third.
 */
const counted = (state: State, beat: number): string =>
  COUNT.format(beat <= 1 ? state.within.size : state.usable.size)

/**
 * Slide 6, From a Pass to One Height, whose figure the readout stands under.
 */
const REDUCTION = SLIDES.find(entry => entry.slide.name === 'From a Pass to One Height')!.slide

describe('slide 6’s readout', () => {
  test.for([0, 1, 2])('stands on beat %i on the count it keeps once every sample it takes away has gone', beat => {
    staging()
    const scene = staged(REDUCTION)
    scene.go(beat, true)
    vi.advanceTimersToNextFrame()
    const figure = scene.svg.querySelector('.tk-title.tk-end')!
    expect(figure.textContent).toBe(counted(states()[beat]!, beat))
  })

  test('names on its third beat the samples out to sea of the coastline', () => {
    staging()
    const scene = staged(REDUCTION)
    scene.go(2, true)
    vi.advanceTimersToNextFrame()
    expect(scene.svg.querySelector('.tk-small.tk-end')!.textContent).toBe('usable, out to sea of the coastline')
  })
})
