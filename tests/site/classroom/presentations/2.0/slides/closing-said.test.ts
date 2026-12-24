import { describe, expect, it } from 'vitest'

import { RECORDING as TALK } from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import * as said from '../../../../../../docs/classroom/presentations/2.0/slides/closing-said.ts'

describe('slide 13’s clock', () => {
  it('gives each beat the seconds the recording gives it, from the second its voice starts', () => {
    const [voiced, hushed] = TALK.voices![12]!
    const [, site, thanks] = TALK.slides[12]!
    const spoken = [voiced!, site!, thanks!, hushed!].map(at => at - voiced!)
    const beats = [...said.RECORDING.starts, said.VOICE_END]
    expect(beats.length).toBe(spoken.length)
    beats.forEach((at, i) => expect(at).toBeCloseTo(spoken[i]!, 1))
  })

  it.each([
    { drawn: 0, now: 0 },
    { drawn: said.SAID.datum, now: said.SAID.datum },
    { drawn: said.SAID.reproduces, now: said.SAID.reproduces - said.CUT.length },
    { drawn: said.SAID.watching, now: said.SAID.watching - said.CUT.length }
  ])('draws the take’s second $drawn once it reads $now', ({ drawn, now }) => {
    expect(said.taken(now)).toBeCloseTo(drawn, 6)
  })
})
