// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { moving } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

describe('the compositing layers both slides hold through a change', () => {
  test.for([
    { during: 0, gap: 4 },
    { during: 0.999, gap: 4 },
    { during: 0.5, gap: 8 }
  ])('stand at $during of the change out of slide $gap and are gone at its end', ({ during, gap }) => {
    const { incoming, outgoing, paint } = moving(gap)
    const layers = (share: number): string[] => {
      paint(share)
      return [incoming, outgoing].map(slide => slide.style.willChange)
    }
    expect([layers(during), layers(1)]).toStrictEqual([
      ['transform', 'transform'],
      ['', '']
    ])
  })
})
