import { describe, expect, it } from 'vitest'

import { type Frame, framed } from '../../../../../docs/.vitepress/theme/components/heights/frame.ts'

/**
 * The bins Bar Harbor's pass stacks in, thirty centimeters either side a
 * centimeter at a time.
 */
const REACH = { reach: 30, size: 1 }

describe('the layout of a pass reduced', () => {
  it.for([
    { beside: true, clear: (frame: Frame) => frame.left - frame.cx - frame.r, width: 688 },
    { beside: false, clear: (frame: Frame) => frame.top - frame.cy - frame.r, width: 342 }
  ])('sets the bins clear of the disc, beside it only on a wide plate, $width pixels across', ({ beside, clear, width }) => {
    const frame = framed(width, 40, REACH)
    expect([frame.side, clear(frame) > 0, frame.read[0], frame.rows > frame.base]).toStrictEqual([beside, true, frame.left, true])
  })

  it('lays out a plate narrower than the narrowest as the narrowest, rounding a fraction of a pixel', () => {
    expect([framed(200, 1, REACH).width, framed(400.4, 1, REACH).width]).toStrictEqual([320, 400])
  })
})
