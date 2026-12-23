import { describe, expect, test } from 'vitest'

import { RECORDING as TALK } from '../../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { swell } from '../../../../../../docs/classroom/presentations/2.0/slides/targets-motion.ts'
import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/targets-said.ts'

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
    const from  = voice[0]!
    const to    = voice[1]!
    const opens = [from, ...TALK.slides[8]!.slice(1)]

    expect(RECORDING.starts).toStrictEqual(opens.map(at => Number((at - from).toFixed(2))))
    expect(RECORDING.total).toBeCloseTo(to - from + 0.9, 2)
  })
})
