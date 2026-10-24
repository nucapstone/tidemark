/**
 * The talk's transitions, one for each gap between its slides in order, each
 * grown from a part of the slide it leaves.
 */
import { BINS_TO_CARDS } from './bins-to-cards.ts'
import { COAST_CARRIES } from './coast-carries.ts'
import { DIVE_DOWN }     from './dive-down.ts'
import { MACHIAS_LEVEL } from './machias-level.ts'
import { MARK_FLIES }    from './mark-flies.ts'
import { MARK_LIFTS }    from './mark-lifts.ts'
import { POINTS_RISE }   from './points-rise.ts'
import { Z_REELS }       from './z-reels.ts'

export const GAPS = [
  COAST_CARRIES, MARK_LIFTS, Z_REELS, MARK_FLIES, DIVE_DOWN, BINS_TO_CARDS, MACHIAS_LEVEL, POINTS_RISE
] as const
