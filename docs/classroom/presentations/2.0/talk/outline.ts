/**
 * What the player reads of each slide before its drawing loads: its name, its
 * beats, its timing, and its speaker, in the talk's order.
 */
import type { Speaker } from '../../corner/portraits.ts'
import type { Recording } from '../slides/timeline.ts'
import { FINDINGS } from './findings.ts'
import { METHOD } from './method.ts'
import { QUESTION } from './question.ts'

/**
 * Where a drawing holds past the last word, `rest` keeps that stretch out of
 * the spoken interval when mapping the edited master back to the take.
 */
export interface Chapter {
  beats: readonly string[]
  name: string
  recording: Recording
  speaker: Speaker
  rest?: number
}

/** The talk's chapters in order. */
export const OUTLINE: readonly Chapter[] = [...QUESTION, ...METHOD, ...FINDINGS]
