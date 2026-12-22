/**
 * Slide 12's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued. The plan's four
 * words sit where the talk as recorded says them.
 */
import { RECORDING as TALK } from '../../../../.vitepress/lib/shared/talk/recorded.ts'
import * as time from './timeline.ts'

export const RECORDING: time.Recording = { starts: [0, 8.6, 37.28, 64.04], total: 69.34 }

const [voiced, hushed] = TALK.voices![11]!
/**
 * The moves taking the slide's clock to the seconds its voice has played.
 */
const VOICED = [...TALK.slides[11]!.slice(1), hushed!].map((end, i) => {
  const from = RECORDING.starts[i]!
  return [from, (RECORDING.starts[i + 1] ?? RECORDING.total) - from, end - voiced!, time.EASE.line] as const
})

export const SAID = {
  add: 50.58,
  agency: 33.54,
  any: 6.32,
  compare: 46.92,
  crosses: 22.7,
  error: 3.98,
  kennebec: 64.24,
  leave: 38.37,
  pass: 11.26,
  same: 7.76,
  split: 55.04,
  tell: 3.38,
  together: 11.5,
  two: 17.42,
  unknown: 13.82,
  which: 28.26
} as const

/**
 * The seconds the voice has played once the slide's clock reads `now`. What
 * loops on the slide runs on these, at the pace the talk is recorded.
 */
export const heard = (now: number): number => time.steps(now, 0, VOICED)
