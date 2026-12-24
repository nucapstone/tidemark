/**
 * The 2.0 talk in order. Each speaker steps through the same drawing the
 * recorded talk shows. A slide timed to individual words carries the clock
 * of its original take, before the recording was edited.
 */
import type { Talk } from '../../deck/talk.ts'
import { dressed } from './dressed.ts'
import { FINDINGS_SLIDES } from './findings-slides.ts'
import { METHOD_SLIDES } from './method-slides.ts'
import { type Chapter, OUTLINE } from './outline.ts'
import { QUESTION_SLIDES } from './question-slides.ts'

/** Every slide's drawing, in the order of `OUTLINE`. */
const DRAWINGS = [...QUESTION_SLIDES, ...METHOD_SLIDES, ...FINDINGS_SLIDES]

/**
 * The talk's slides in order, each wearing the type, hues, and marks they
 * share, with its head where the talk's boards set it.
 */
export const SLIDES: readonly (Chapter & Talk['slides'][number])[] = OUTLINE.map((chapter, index) =>
  Object.assign({ slide: dressed(DRAWINGS[index]!) }, chapter)
)
