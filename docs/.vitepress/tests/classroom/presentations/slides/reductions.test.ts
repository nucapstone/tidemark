import { describe, expect, it } from 'vitest'

import { states } from '../../../../../classroom/presentations/1.0/slides/reductions.ts'

describe('slide 6’s reductions', () => {
  it('holds one moment for each sample a beat takes away, sorted from the first to go', () => {
    for (const state of states()) {
      expect(state.leaving).toHaveLength(state.leave.size)
      expect([...state.leaving]).toStrictEqual([...state.leave.values()].toSorted((one, other) => one - other))
    }
  })
})
