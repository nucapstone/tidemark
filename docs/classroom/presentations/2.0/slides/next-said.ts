/**
 * Slide 12's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued.
 */
import { RECORDING as TALK } from '../../../../.vitepress/lib/shared/talk/recorded.ts'
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 8.6, 37.28, 64.04], total: 69.34 }

const [voiced, hushed] = TALK.voices![11]!
/**
 * The seconds from the start of the voice at which each beat ends in the talk
 * as recorded, whose own pace the glint on the bar keeps.
 */
export const HEARD = [...TALK.slides[11]!.slice(1), hushed!].map(at => at - voiced!)

export const SAID = {
  add: 50.44,
  agency: 33.54,
  any: 6.32,
  compare: 46.68,
  crosses: 22.7,
  error: 3.98,
  kennebec: 64.24,
  leave: 38.3,
  pass: 11.26,
  same: 7.76,
  split: 54.92,
  tell: 3.38,
  together: 11.5,
  two: 17.42,
  unknown: 13.82,
  which: 28.26
} as const
