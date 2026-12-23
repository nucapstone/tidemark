import { describe, expect, it } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { stopAt } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recording.ts'
import { localTime } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'

describe('a slide’s own clock', () => {
  it('opens each beat at the corresponding moment of the original take, in either direction', () => {
    const times = RECORDING.slides.flat()
    for (const seconds of [...times, ...times.toReversed()]) {
      const stop = stopAt(RECORDING.slides, seconds)
      const source = SLIDES[stop.slide]!.recording
      expect(localTime(stop, seconds)).toBeCloseTo(source.starts[stop.beat]!, 5)
      const ends = [...source.starts.slice(1), source.total]
      expect(localTime(stop)).toBeCloseTo(ends[stop.beat]!, 5)
    }
  })
})
