/**
 * The 1.0 talk in order: each slide with its speaker, the transition after
 * each slide, the two cues, and the sounds they play.
 */
import type { Talk }   from '../../deck/deck.ts'
import { CLOSING_CUE } from '../cues/closing.ts'
import { OPENING_CUE } from '../cues/opening.ts'
import { SLIDES }      from '../slides/slides.ts'
import { GAPS }        from '../transitions/transitions.ts'
import { SOUNDS }      from './sounds.ts'

export const TALK: Talk = {
  closing : CLOSING_CUE,
  gaps    : GAPS,
  opening : OPENING_CUE,
  slides  : SLIDES,
  sounds  : SOUNDS
}
