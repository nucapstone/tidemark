// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'

import { RECORDING as TALK } from '../../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { ripple, swell } from '../../../../../../docs/classroom/presentations/2.0/slides/targets-motion.ts'
import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/targets-said.ts'

describe('slide 9’s ring', () => {
  test.each([
    [-0.1, '7.2', '0.00', '1.6'],
    [0.225, '16.7', '0.60', '3.7'],
    [0.45, '23.4', '0.80', '5.2'],
    [0.675, '27.4', '0.20', '6.1'],
    [0.9, '28.8', '0.00', '6.4']
  ])('stands %f s in at radius %s, opacity %s, and stroke %s', (seconds, r, opacity, stroke) => {
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    ripple(ring, seconds)

    expect(ring.getAttribute('r')).toBe(r)
    expect(ring.getAttribute('opacity')).toBe(opacity)
    expect(ring.style.strokeWidth).toBe(stroke)
  })
})

describe('slide 9’s swell', () => {
  test.each([
    [0, 0],
    [0.25, 0.5],
    [0.375, 0.875],
    [0.5, 1],
    [0.75, 0.5],
    [1, 0]
  ])('stands %f of the way through its length %f out', (share, out) => {
    expect(swell(share)).toBeCloseTo(out, 6)
  })
})

describe('slide 9’s recording', () => {
  test('spans each beat exactly as long as the talk does, then the slide’s rest', () => {
    const voice = TALK.voices![8]!
    const from = voice[0]!
    const to = voice[1]!
    const opens = [from, ...TALK.slides[8]!.slice(1)]

    expect(RECORDING.starts).toStrictEqual(opens.map(at => Number((at - from).toFixed(2))))
    expect(RECORDING.total).toBeCloseTo(to - from + 0.9, 2)
  })
})
