/**
 * The 2.0 talk in order. Each speaker steps through the same drawing the
 * recorded talk shows. A slide timed to individual words carries the clock
 * of its original take, before the recording was edited.
 */
import type { Talk } from '../../deck/deck.ts'
import type { Recording } from '../slides/timeline.ts'
import { BOARD_HEAD } from '../../stage/schemas.ts'
import { FINDINGS } from './findings.ts'
import { METHOD } from './method.ts'
import { QUESTION } from './question.ts'

/**
 * Where a drawing holds past the last word, keep that rest out of the
 * spoken interval when mapping the edited master back to the take.
 */
type Chapter = Talk['slides'][number] & { recording: Recording; rest?: number }

/**
 * The talk's slides in order, each wearing the type, hues, and marks they
 * share, with its head where the talk's boards set it.
 */
export const SLIDES: readonly Chapter[] = [...QUESTION, ...METHOD, ...FINDINGS].map(chapter => ({
  ...chapter,
  slide: { ...chapter.slide, cls: `tk-board-type ${chapter.slide.cls}`, head: BOARD_HEAD }
}))
