import * as svg from '@tidemark/kit/drawing'

import shipped from '../../rendered/residuals.json' with { type: 'json' }

/**
 * Which readings a reader sets around the pass, a gauge reporting on its
 * usual cadence, two readings the window apart, or an outage.
 */
export type Case = (typeof CASES)[number]

/**
 * The readings either side of the pass, the minutes between them, and
 * whether they sit close enough for the pass to pair.
 */
export interface Bracket {
  readonly after  : number
  readonly before : number
  readonly gap    : number
  readonly paired : boolean
}

/**
 * The numbers that lay the drawing out, a plate `width` pixels wide whose
 * plot runs from `left` to `width` less `right` across `reach` minutes either
 * side of the pass, its level between `top` and `bottom` and its ruler at
 * `ruler`, with SWOT's made-up height `above` meters over the gauge's level
 * at the pass, each reading a point of radius `point`.
 */
export interface Tuning {
  readonly above  : number
  readonly bottom : number
  readonly left   : number
  readonly point  : number
  readonly reach  : number
  readonly right  : number
  readonly ruler  : number
  readonly top    : number
  readonly width  : number
}

/**
 * The minutes between a gauge's readings on its usual cadence.
 */
const CADENCE = 6
/**
 * The minutes an outage leaves without a reading, centered on the pass.
 */
const OUTAGE = 180
/**
 * The period of the principal lunar semidiurnal tide, M2, in minutes, which
 * the made-up level rises and falls on.
 */
const M2 = 745.2

export const CASES = ['regular', 'limit', 'outage'] as const
export const OPENS: Case = 'regular'
/**
 * The most minutes apart the readings around a pass may sit for the pass to
 * pair, as `window_minutes` in `PipelineConfig` sets by default.
 */
export const WINDOW: number = shipped.window
export const TUNING: Tuning = {
  above  : 0.09,
  bottom : 220,
  left   : 70,
  point  : 4,
  reach  : 102,
  right  : 30,
  ruler  : 296,
  top    : 44,
  width  : 1000
}

/**
 * A made-up gauge level in meters at `minutes` from the pass, a tide on the
 * M2 period.
 */
export const levelAt = (minutes: number): number => 0.62 + 0.42 * Math.sin(svg.TAU * (minutes + 140) / M2)

/**
 * The minutes of each reading the gauge publishes around the pass in `which`,
 * none of them at the pass itself.
 */
export function readingsOf(which: Case): number[] {
  const all  = svg.range(-99, 99, CADENCE)
  const kept = { limit: WINDOW / 2, outage: OUTAGE / 2, regular: 0 }[which]
  return all.filter(minutes => Math.abs(minutes) >= kept)
}

/**
 * The readings either side of the pass among `readings`.
 */
export function bracketOf(readings: readonly number[]): Bracket {
  const before = Math.max(...readings.filter(minutes => minutes < 0))
  const after  = Math.min(...readings.filter(minutes => minutes > 0))
  return { after, before, gap: after - before, paired: after - before <= WINDOW }
}

/**
 * The level at the pass on the line between the readings of `bracket`.
 */
export const pairedOf = ({ after, before, gap }: Bracket): number =>
  svg.lerp(levelAt(before), levelAt(after), -before / gap)

/**
 * The sentence beneath the ruler, the gap of `bracket` against the window.
 */
export const saidOf = ({ gap, paired }: Bracket): string =>
  paired
    ? `${gap} min apart, within ${WINDOW}, so the pass pairs`
    : `${gap} min apart, past ${WINDOW}, so the pass pairs with no level`

/**
 * Where a minute stands across the plate.
 */
export const xOf = (minutes: number, tuning: Tuning = TUNING): number =>
  svg.lerp(tuning.left, tuning.width - tuning.right, (minutes + tuning.reach) / (2 * tuning.reach))

/**
 * Where a level in meters stands on the plate, the levels of every reading
 * and SWOT's height fitting between the top and the bottom.
 */
export function yOf(tuning: Tuning = TUNING): (meters: number) => number {
  const levels = [...readingsOf('regular').map(levelAt), levelAt(0) + tuning.above]
  const [low, high] = [Math.min(...levels) - 0.04, Math.max(...levels) + 0.04]
  return meters => svg.lerp(tuning.bottom, tuning.top, (meters - low) / (high - low))
}
