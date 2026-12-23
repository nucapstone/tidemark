/**
 * The clock the 2.0 talk's later slides move on: seconds on the slide's own
 * recording, which a slide reads its words' moments against, and the easings
 * its marks arrive along.
 */
import { clamp, cubicInOut, cubicOut, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'

/**
 * A slide's recording: the second each beat opens at and the second it ends.
 */
export interface Recording {
  starts: readonly number[]
  total: number
}

/**
 * An easing from a share of a motion's length to how far it has come.
 */
export type Ease = (share: number) => number

/**
 * The easings a mark arrives along: out, in and out, in, a steady pace, a
 * spring that overshoots and settles, and a pen's stroke, quick off the mark
 * and easing into its end.
 */
export const EASE = {
  in: (u: number): number => clamp(u) ** 2,
  inOut: cubicInOut,
  line: (u: number): number => clamp(u),
  out: cubicOut,
  pen: (u: number): number => 1 - (1 - clamp(u)) ** 1.7,
  spring: (u: number): number => (u >= 1 ? 1 : 1 - Math.exp(-6 * clamp(u)) * Math.cos(10.5 * clamp(u)))
} as const satisfies Record<string, Ease>

/**
 * How far a motion `length` seconds long has come at `now`, once it began at
 * `from`, along `ease`.
 */
export const run = (now: number, from: number, length: number, ease: Ease = EASE.out): number =>
  ease(clamp((now - from) / length))

/**
 * A value that starts at `start` and follows `moves` in order: each is the
 * second it begins, how long it lasts, the value it ends on, and its easing.
 * A move runs from the value the move before it ended on, whether or not that
 * move had finished.
 */
export function steps(
  now: number,
  start: number,
  moves: readonly (readonly [number, number, number, Ease?])[]
): number {
  let value = start
  let from = start
  for (const [at, length, to, ease] of moves) {
    if (now < at) break
    value = lerp(from, to, run(now, at, length, ease))
    from = to
  }
  return value
}

/**
 * The seconds a slide's voice has played once its clock reads `now`, given the
 * second the edited recording opens each of the slide's beats and the seconds
 * its voice starts and stops. What loops on a slide runs on these, at the pace
 * the talk is recorded.
 */
export function paced(
  beats     : readonly number[],
  recording : Recording,
  voice     : readonly number[]
): (now: number) => number {
  const [voiced, hushed] = voice
  const moves = [...beats.slice(1), hushed!].map((end, i) => {
    const from = recording.starts[i]!
    return [from, (recording.starts[i + 1] ?? recording.total) - from, end - voiced!, EASE.line] as const
  })
  return now => steps(now, 0, moves)
}

/**
 * The seconds the speaker has reached on the slide's recording: the beat's
 * start plus how long the beat has stood, held to the beat's end, so a beat
 * the scene jumps to draws as it ends.
 */
export function clock(recording: Recording): (sc: Scene) => number {
  return sc => {
    const { beat } = sc
    if (beat < 0) return 0
    const start = recording.starts[beat] ?? 0
    const end = recording.starts[beat + 1] ?? recording.total
    return Math.min(start + sc.p(beat, 1e4, 0, share => share) * 1e4, end)
  }
}
