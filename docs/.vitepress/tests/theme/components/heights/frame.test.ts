import { describe, expect, it } from 'vitest'

import { type Frame, framed } from '../../../../theme/components/heights/frame.ts'

describe('the layout of a pass reduced', () => {
  it.for([
    { beside: true, clear: (frame: Frame) => frame.left - frame.cx - frame.r, width: 688 },
    { beside: false, clear: (frame: Frame) => frame.top - frame.cy - frame.r, width: 342 }
  ])('sets the bins clear of the disc, beside it only on a wide plate, $width pixels across', ({ beside, clear, width }) => {
    const frame = framed(width, 40)
    expect([frame.side, clear(frame) > 0, frame.read[0], frame.rows > frame.base]).toStrictEqual([beside, true, frame.left, true])
  })
})
