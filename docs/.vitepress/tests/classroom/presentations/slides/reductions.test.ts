import { describe, expect, it } from 'vitest'

import { states }         from '../../../../../classroom/presentations/1.0/slides/reductions.ts'
import { PLAYED_THROUGH } from '../../../common/presentations/stage.ts'

describe('slide 6’s reductions', () => {
  it('holds one moment for each sample a beat takes away, sorted from the first to go', PLAYED_THROUGH, () => {
    for (const state of states()) {
      const sorted = [...state.leave.values()].toSorted((one, other) => one - other)
      expect(state.leaving).toHaveLength(state.leave.size)
      expect([...state.leaving]).toStrictEqual(sorted)
    }
  })
})
