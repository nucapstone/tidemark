import { describe, expect, it } from 'vitest'

import { states }         from '../../../../../classroom/presentations/1.0/slides/reductions.ts'
import * as pass          from '../../../../lib/shared/heights/pass.ts'
import { PLAYED_THROUGH } from '../../../common/presentations/stage.ts'

describe('slide 6’s reductions', () => {
  it('holds one moment for each sample a beat takes away, sorted from the first to go', PLAYED_THROUGH, () => {
    for (const state of states()) {
      const sorted = [...state.leave.values()].toSorted((one, other) => one - other)
      expect(state.leaving).toHaveLength(state.leave.size)
      expect([...state.leaving]).toStrictEqual(sorted)
    }
  })

  it.each(states().map((state, beat) => ({ beat, state })))(
    'reduces on beat $beat as a fresh reduction of the beat’s usable samples does, its bootstrap aside',
    ({ state }) => {
      expect(state.red).toStrictEqual({
        ...pass.reduced([...state.usable], state.step.reduction, 0),
        bootstrap: expect.any(Number)
      })
    }
  )

  it('makes one reduction for each setting its beats take, which the beats repeating it share', () => {
    const made  = states()
    const steps = new Set(made.map(state => JSON.stringify(state.step)))
    expect(new Set(made.map(state => state.red)).size).toBe(steps.size)
  })

  it('reads on its second beat the reduction `pass.reductionOf` holds for the defaults', () => {
    expect(states()[1]!.red).toBe(pass.reductionOf(pass.DEFAULTS))
  })
})
