import { describe, expect, it } from 'vitest'

import { carriedWest, coastOf } from '../../../../../../docs/classroom/presentations/2.0/slides/data-veil.ts'

describe('the ground slide 6 lays past where its land data ends', () => {
  it('carries the points on the western edge out, and no other', () => {
    expect(carriedWest('M2,0L2,5L4,4L6,0ZM3,1L4,1L4,2Z', -9)).toBe('M-9,0L-9,5L4,4L6,0ZM3,1L4,1L4,2Z')
  })
})

describe('the coast slide 6’s veil is cut along', () => {
  it.each([
    {
      line  : 'M0,5L4,4L6,0',
      shore : 'M0,0L0,5L4,4L6,0Z',
      title : 'leaves out the edges that crop the land along its bounding box'
    },
    {
      line  : 'M1,5L1,3L0,5L4,4L6,0L5,2L6,2',
      shore : 'M0,5L4,4L6,0L5,2L6,2L6,5L1,5L1,3Z',
      title : 'keeps a run between two crops whole through the ring’s first point'
    },
    {
      line  : 'M0,0L4,9L9,5ZM2,2L3,2L3,3Z',
      shore : 'M0,0L4,9L9,5ZM2,2L3,2L3,3Z',
      title : 'keeps a ring whole where none of its edges crops it'
    }
  ])('$title', ({ line, shore }) => {
    expect(coastOf(shore)).toBe(line)
  })
})
