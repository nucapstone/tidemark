import { DURATIONS, PAUSES } from '@tidemark/kit/drawing'

import type { Move } from './drawn.ts'

/**
 * The pieces of the drawing its motion moves: the water, each stretch of the
 * reading's height, and the label of each.
 */
export type Piece = 'gaugeLabel' | 'gaugeStretch' | 'ontoLabel' | 'ontoStretch' | 'water'

/**
 * What the drawing plays as it comes into view, the reading rising off the
 * gauge's datum and carried down the offset onto NAVD 88, each piece under the
 * step it comes in at and the way it moves.
 */
export const SCRIPT: Readonly<Record<Piece, readonly [step: number, move: Move]>> = {
  gaugeLabel   : [2, 'fade'],
  gaugeStretch : [1, 'up'],
  ontoLabel    : [4, 'fade'],
  ontoStretch  : [3, 'down'],
  water        : [1, 'lift']
}
/**
 * How long the motion waits before each of its steps, in milliseconds, the
 * first counted from the moment the drawing comes into view.
 */
export const WAITS = [PAUSES.land, DURATIONS.travel, PAUSES.land, DURATIONS.travel] as const
