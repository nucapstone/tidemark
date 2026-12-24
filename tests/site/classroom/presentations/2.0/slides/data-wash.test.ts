import { describe, expect, it } from 'vitest'

import { uncovered } from '../../../../../../docs/classroom/presentations/2.0/slides/data-wash.ts'

describe('the ground slide 6’s passes never reach', () => {
  it.each([
    ['the whole box, with no swath over it', [], 'M0 0 L10 0 L10 10 L0 10 Z'],
    [
      'what lies beside a swath',
      [
        [
          [2, 0],
          [4, 0],
          [4, 10],
          [2, 10]
        ]
      ],
      'M0 0 L2 0 L2 10 L0 10 ZM4 0 L10 0 L10 10 L4 10 Z'
    ],
    [
      'no seam where two swaths lie over each other',
      [
        [
          [2, 0],
          [6, 0],
          [6, 10],
          [2, 10]
        ],
        [
          [4, 0],
          [8, 0],
          [8, 10],
          [4, 10]
        ]
      ],
      'M0 0 L2 0 L2 10 L0 10 ZM8 0 L10 0 L10 10 L8 10 Z'
    ],
    [
      'nothing of a box one swath covers',
      [
        [
          [-1, -1],
          [11, -1],
          [11, 11],
          [-1, 11]
        ]
      ],
      ''
    ]
  ] as const)('is %s', (_, swaths, path) => {
    expect(uncovered([0, 0, 10, 10], swaths)).toBe(path)
  })
})
