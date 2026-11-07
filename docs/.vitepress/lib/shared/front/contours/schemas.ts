import type { Along }     from '../../drawing/schemas.ts'
import type { ColorName } from '../../identity/palette.ts'

/**
 * The contours behind the front page, where a pair is the shallowest line's
 * value beside what each deeper line adds to it. The middle line rests `base`
 * of the way down, the water makes one turn every `period` milliseconds and is
 * redrawn at most `fps` times a second, a cap that falls between whole frames
 * at the common refresh rates so the water is redrawn on a steady beat, the
 * lines open over the first `run` windows a reader scrolls, and each window
 * scrolled carries a line through `carry` turns. No two `ripples` share a rate,
 * and one runs against the others, so the surface never repeats inside a turn.
 */
export interface Depths {
  apart   : number
  base    : number
  carry   : Along
  drift   : { height: number, lean: number, rate: number }
  fps     : number
  height  : number
  ink     : { fades: readonly number[], lead: Ink, rest: Omit<Ink, 'opacity'> }
  lag     : Along
  lines   : number
  opening : number
  period  : number
  rate    : Along
  ripples : readonly { height: number, speed: number, waves: number }[]
  run     : number
  span    : number
  step    : number
  stretch : Along
  sway    : { height: number, lean: number }
  swell   : Along
}

/**
 * How one line is drawn, at an opacity and a width, in a palette color or a
 * role.
 */
export interface Ink {
  opacity : number
  stroke  : ColorName
  width   : number
}

export const DEPTHS: Depths = {
  apart   : 30,
  base    : 0.6,
  carry   : [1.5, -0.15],
  drift   : { height: 9, lean: 0.3, rate: 0.7 },
  fps     : 35,
  height  : 420,
  lag     : [0, 0.8],
  lines   : 5,
  opening : 14,
  period  : 24_000,
  rate    : [1, 0.07],
  run     : 1.6,
  span    : 1200,
  step    : 10,
  stretch : [1, 0.03],
  sway    : { height: 6, lean: 0.4 },
  swell   : [30, -1.3],

  ink: {
    fades : [0.26, 0.22, 0.2, 0.18],
    lead  : { opacity: 0.35, stroke: 'link', width: 2.4 },
    rest  : { stroke: 'toronto-pale', width: 1.3 }
  },

  ripples: [
    { height: 1, speed: 1, waves: 3.6 },
    { height: 0.45, speed: -0.62, waves: 6.1 },
    { height: 0.2, speed: 1.75, waves: 10.4 }
  ]
}
