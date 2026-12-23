import { describe, expect, it } from 'vitest'

import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/measurement-said.ts'
import { RECORDING as TALK } from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { localTime } from '../../../../../../docs/.vitepress/theme/components/talk/stops.ts'

const SLIDE = 2
const voice = TALK.voices![SLIDE]![0]!
const end = TALK.voices![SLIDE]![1]!
const opens = TALK.slides[SLIDE]!.map((at, beat) => (beat ? at : voice))
const moments = opens.flatMap((at, beat) => {
  const until = opens[beat + 1] ?? end
  return [at, (at + until) / 2, until].map(second => ({ beat, second }))
})

describe('slide 3’s clock', () => {
  it.each(moments)('runs beat $beat at the recording’s own pace at $second s', ({ beat, second }) => {
    expect(localTime({ beat, slide: SLIDE }, second)).toBeCloseTo(second - voice)
  })

  it('keeps running through the rest after the voice ends', () => {
    const rested = TALK.slides[SLIDE + 1]![0]!
    expect(localTime({ beat: opens.length - 1, slide: SLIDE }, rested)).toBeCloseTo(rested - voice)
    expect(RECORDING.total).toBeGreaterThan(rested - voice)
  })
})
