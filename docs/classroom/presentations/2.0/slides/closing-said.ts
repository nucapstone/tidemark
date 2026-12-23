/**
 * Slide 13 starts each beat and motion 0.1 s ahead of its word. Its clock
 * reads `VOICE_END` as the voice stops, and the picture holds another
 * 0.93 s, until the outro takes over.
 */
import { RECORDING as TALK } from '../../../../.vitepress/lib/shared/talk/recorded.ts'
import * as time from './timeline.ts'

export const SAID = {
  baranes: 26.68,
  command: 16.98,
  datum: 8.68,
  findings: 18.38,
  gauges: 2.84,
  half: 2.34,
  question: 1.18,
  release: 14.06,
  replay: 14.62,
  reproduces: 10.68,
  satellite: 4.08,
  watching: 29.68
} as const
export const VOICE_END = SAID.watching + 0.32
// The slide starts to move under the change into it, so its clock has run this long as the voice starts.
const UNDER = 0.35
export const RECORDING: time.Recording = {
  starts: [UNDER, 23.58, 25.64],
  total: VOICE_END + 0.93
}

/**
 * The seconds the voice has played once the slide's clock reads `now`, the
 * last beat's voice ending at `VOICE_END`.
 */
export const heard = time.paced(TALK.slides[12]!, { ...RECORDING, total: VOICE_END }, TALK.voices![12]!)
