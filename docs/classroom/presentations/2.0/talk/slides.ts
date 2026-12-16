/**
 * The 2.0 talk in order. Each speaker steps through the same drawing the
 * recorded talk shows. A slide timed to individual words carries the clock
 * of its original take, before the recording was edited.
 */
import type { Talk }      from '../../deck/deck.ts'
import type { Recording } from '../slides/timeline.ts'
import { FINDINGS }       from './findings.ts'
import { METHOD }         from './method.ts'
import { QUESTION }       from './question.ts'

/**
 * Where a drawing holds past the last word, keep that rest out of the
 * spoken interval when mapping the edited master back to the take.
 */
type Chapter = Talk['slides'][number] & { recording: Recording, rest?: number }

export const SLIDES: readonly Chapter[] = [...QUESTION, ...METHOD, ...FINDINGS]
