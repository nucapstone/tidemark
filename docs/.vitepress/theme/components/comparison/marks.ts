import { lerp } from '@tidemark/kit/drawing'
import { tv }   from 'tailwind-variants/lite'

import { MOST } from '../../../lib/shared/comparison/passes.ts'

/**
 * The classes of the marks the three cards share: a target's column Celadon
 * and a hatched Apricot where it never settles, the goal a Celadon band, the
 * median and its interval Toronto, the random orderings Seacaller, and the
 * pass a count stands at Apricot.
 */
export const MARKS = tv({
  slots: {
    band    : 'veil-toronto-shown/24',
    bead    : 'fill-seacaller-shown',
    column  : 'fill-celadon-shown',
    goal    : 'veil-celadon-shown/16',
    grid    : 'pen-grid',
    hatch   : 'pen-apricot-shown stroke-1',
    knob    : 'fill-raised stroke-apricot-shown stroke-2',
    line    : 'pen-toronto-shown stroke-2',
    needed  : 'pen-apricot-shown stroke-1 dash-unknown',
    open    : 'stroke-apricot-shown stroke-1',
    ring    : 'fill-none stroke-ink stroke-2',
    tick    : 'pen-seacaller-shown stroke-2',
    ticker  : 'fill-quiet font-numerals text-11 tracking-0.1 uppercase'
  }
})()

/**
 * The classes a mark glides to its new place and size by, its height and
 * offset too, still where a reader prefers reduced motion.
 */
export const GROWS = 'motion-safe:transition-[height,y] duration-settle ease-glide'

/**
 * Where `passes` stands across a log axis from one pass to the most any
 * target holds, between `from` and `to` pixels.
 */
export const logAt = (passes: number, from: number, to: number, most = MOST): number =>
  lerp(from, to, Math.log(Math.max(1, passes)) / Math.log(Math.max(2, most)))

/**
 * The passes a log axis writes under its marks, one, round counts that fit
 * under the most, and the most itself, fewer where `few`.
 */
export const logMarks = (few: boolean, most = MOST): number[] =>
  [...(few ? [1, 5, 20] : [1, 2, 5, 10, 20, 50]).filter(each => each < most * 0.8), most]
