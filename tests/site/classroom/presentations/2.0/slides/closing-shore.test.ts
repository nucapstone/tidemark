import { describe, expect, it } from 'vitest'

import { alongPath, mainland } from '../../../../../../docs/classroom/presentations/2.0/slides/closing-shore.ts'

describe('the points along a path', () => {
  it.each([
    { d: 'M0,0L10,0M50,0L60,0', name: 'adds no length for the move between stretches', xs: [0, 5, 10, 55, 60] },
    { d: 'M0,0L10,0Z', name: 'walks back along a stretch `Z` closes', xs: [0, 5, 10, 5, 0] }
  ])('$name', ({ d, xs }) => {
    expect(alongPath(d, 5).map(([x]) => x)).toStrictEqual(xs)
  })
})

describe('the mainland inside the frame', () => {
  it('follows the longest stretch west to east, stopping where the chart jumps to another part', () => {
    const line = mainland('M400,100L100,100M700,500L750,500')
    expect([line.length, line[0], line.at(-1)].map(String)).toStrictEqual(['600', '100,100', '400,100'])
  })
})
