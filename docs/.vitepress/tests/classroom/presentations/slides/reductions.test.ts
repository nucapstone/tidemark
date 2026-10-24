import { describe, expect, it } from 'vitest'

import { states } from '../../../../../classroom/presentations/1.0/slides/reductions.ts'

/**
 * The time a test reading every state takes, since each state bootstraps its
 * uncertainties, which runs past the default five seconds under coverage.
 */
const BOOTSTRAPPED = { timeout: 30_000 }

describe('slide 6’s reductions', () => {
  it('holds one moment for each sample a beat takes away, sorted from the first to go', BOOTSTRAPPED, () => {
    for (const state of states()) {
      const sorted = [...state.leave.values()].toSorted((one, other) => one - other)
      expect(state.leaving).toHaveLength(state.leave.size)
      expect([...state.leaving]).toStrictEqual(sorted)
    }
  })
})
