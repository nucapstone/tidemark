/**
 * Slide 1's recording: where each beat of the take opens, how its seconds stand
 * to the recorded talk's, and the second of the take each motion starts on. The
 * total runs 0.9 s past the last word, while the closing quote mark settles.
 */
import { RECORDING as TALK } from '../../../../.vitepress/lib/shared/talk/recording/recorded.ts'
import { OPENING_CUE } from '../cues/opening.ts'
import { MARKS } from '../cues/staff.ts'
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 8.87, 17.41], total: 29.41 }

/**
 * The second of the take at each beat and at the last word, beside the seconds
 * the recorded talk has run there since its cue uncovered the slide.
 */
const HEARD = [
  [0, 0],
  ...RECORDING.starts.slice(1).map((take, i) => [take, TALK.slides[0]![i + 1]! - OPENING_CUE.reveal / 1000]),
  [RECORDING.total - 0.9, TALK.voices![0]![1]! - OPENING_CUE.reveal / 1000]
] as [number, number][]

/**
 * Reads `value` off one column of `HEARD` against the other, on the line through
 * the pair of rows around it, and at one second a second past the last row.
 */
function across(from: 0 | 1, value: number): number {
  const to = from === 0 ? 1 : 0
  const found = HEARD.findIndex(row => row[from] > value)
  const next = found < 0 ? HEARD.length : found
  const low = HEARD[next - 1]!
  const high = HEARD[next] ?? [low[0] + 1, low[1] + 1]
  return low[to] + ((value - low[from]) / (high[from] - low[from])) * (high[to] - low[to])
}

/**
 * The milliseconds the recorded talk has run when the take stands at `ms`, so a
 * motion timed on it keeps its pace however the take's beats stretch.
 */
export const heard = (ms: number): number => 1000 * across(0, ms / 1000)

/**
 * The second of the take the slide stands at on the recorded talk's `second`.
 */
export const taken = (second: number): number => across(1, second - OPENING_CUE.reveal / 1000)

/**
 * The second of the take on which the staff of the slide's cue closes round the
 * frame.
 */
export const FRAMED = taken(MARKS.at(-1)! / 1000)

/**
 * The second of the take on which each word's motion starts. A word written
 * through `taken` is given as the second of the recorded talk on which its
 * motion shows. `quote` holds each word of the question, in the order the slide
 * writes them.
 */
export const SAID = {
  baranes: taken(12.89),
  emma: taken(7.48),
  gauges: taken(17.82),
  james: taken(10.02),
  kaylee: taken(8.82),
  lowcost: taken(17),
  question: 16.61,
  quote: [
    taken(27.355),
    taken(27.412),
    taken(27.633),
    taken(27.901),
    taken(28.138),
    taken(28.437),
    taken(28.736),
    taken(29.021),
    taken(29.187),
    taken(29.5),
    taken(29.722),
    taken(29.838),
    taken(30.018)
  ],
  tidemark: taken(5.85),
  whether: 17.41
} as const
