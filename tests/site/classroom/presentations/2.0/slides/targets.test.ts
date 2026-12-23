import { describe, expect, test } from 'vitest'

import { RECORDING as TALK } from '../../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/targets-said.ts'

describe('slide 9’s recording', () => {
  test('spans each beat exactly as long as the talk does, then the slide’s rest', () => {
    const from = TALK.voices![8]![0]!
    const to = TALK.voices![8]![1]!
    const opens = [from, ...TALK.slides[8]!.slice(1)]

    expect(RECORDING.starts).toStrictEqual(opens.map(at => Number((at - from).toFixed(2))))
    expect(RECORDING.total).toBeCloseTo(to - from + 0.9, 2)
  })
})
