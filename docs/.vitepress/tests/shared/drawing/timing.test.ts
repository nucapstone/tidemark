import { describe, expect, it } from 'vitest'

import * as timing from '../../../lib/shared/drawing/timing.ts'

describe('the curves a motion eases along', () => {
  it.each([
    { curve: timing.cubicInOut, named: 'cubicInOut', through: [-1, 0, 0.25, 0.5, 1, 2], want: [0, 0, 0.0625, 0.5, 1, 1] },
    { curve: timing.cubicOut, named: 'cubicOut', through: [-1, 0, 0.5, 0.75, 1, 2], want: [0, 0, 0.875, 0.984375, 1, 1] },
    { curve: timing.easeOut, named: 'easeOut', through: [-1, 0, 0.5, 1, 2], want: [0, 0, 0.9375, 1, 1] },
    { curve: timing.sineInOut, named: 'sineInOut', through: [-1, 0, 1, 2], want: [0, 0, 1, 1] },
    { curve: timing.smoothstep, named: 'smoothstep', through: [-1, 0, 0.25, 0.5, 1, 2], want: [0, 0, 0.15625, 0.5, 1, 1] }
  ])('runs $named from rest to its end, holding at either end', ({ curve, through, want }) => {
    expect(through.map(curve)).toStrictEqual(want)
  })

  it('runs sineInOut along a half cosine, symmetric about its middle', () => {
    expect(timing.sineInOut(0.25)).toBeCloseTo((1 - Math.SQRT1_2) / 2, 12)
    expect(timing.sineInOut(0.25) + timing.sineInOut(0.75)).toBeCloseTo(1, 12)
  })
})
