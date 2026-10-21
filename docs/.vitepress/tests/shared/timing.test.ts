import { describe, expect, it } from 'vitest'

import * as timing from '../../lib/shared/timing.ts'

describe('the curves a motion eases along', () => {
  it.each([
    { curve: timing.easeOut, named: 'easeOut', through: [-1, 0, 0.5, 1, 2], want: [0, 0, 0.9375, 1, 1] },
    { curve: timing.smoothstep, named: 'smoothstep', through: [-1, 0, 0.25, 0.5, 1, 2], want: [0, 0, 0.15625, 0.5, 1, 1] }
  ])('runs $named from rest to its end, holding at either end', ({ curve, through, want }) => {
    expect(through.map(curve)).toStrictEqual(want)
  })
})
