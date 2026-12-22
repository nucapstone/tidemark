/**
 * How far each layer of a target's mark has come at `now`, on the chart and
 * on the map, which follow the same words at their own paces: the wash once
 * the offset is named, the disc and the dash once the spread is, and a pulse
 * where the speaker names the target.
 */
import { keyed } from './motion.ts'
import { EASE, run } from './timeline.ts'
import { glide } from './targets-motion.ts'
import { SAID } from './targets-said.ts'
import { TARGETS, type Target } from './targets-data.ts'
import type { Layers } from './targets-marks.ts'

/**
 * The seconds after a word that each layer opens, and the gap between
 * neighbors: the wash, the disc, the wash's leaving, and the dash.
 */
interface Pace {
  dash: readonly [number, number]
  disc: readonly [number, number]
  gone: readonly [number, number]
  wash: readonly [number, number]
}

export const CHART_PACE: Pace = { dash: [0, 0.06], disc: [0.3, 0.07], gone: [0.6, 0.07], wash: [0.1, 0.06] }
export const MAP_PACE: Pace = { dash: [0.15, 0.05], disc: [0.5, 0.06], gone: [0.8, 0.06], wash: [0.2, 0.05] }

/**
 * Each target's place among those of `list` that `pick` keeps.
 */
const ranked = (list: readonly Target[], pick: (target: Target) => boolean): ReadonlyMap<Target, number> =>
  new Map(list.filter(pick).map((target, index) => [target, index]))

/**
 * Where each target stands in the order its layers open, over the targets
 * `list` draws: those the offset names, those holding both measures, and those
 * missing one.
 */
export const ranks = (list: readonly Target[]) => ({
  held: ranked(list, target => target.both),
  lost: ranked(list, target => !target.both),
  wash: ranked(list, target => target.inOff)
})

export type Ranks = ReturnType<typeof ranks>

/**
 * The second the speaker names each near miss.
 */
export const SPOTS: Record<string, number> = {
  Bath: SAID.bath,
  'East Boothbay': SAID.boothbay,
  'Fore River': SAID.fore,
  'Machias radar': SAID.radar,
  'Machias ultrasonic': SAID.machias
}

/**
 * The layers of `target`'s mark at `now`, where `order` ranks the targets each
 * layer opens for and `peak` is how far a pulse swells it.
 */
export function layersOf(now: number, target: Target, order: Ranks, pace: Pace, peak: number): Layers {
  const wash = order.wash.get(target)
  const held = order.held.get(target)
  const lost = order.lost.get(target)
  const leave =
    held === undefined
      ? run(now, SAID.nine, 0.3, glide)
      : run(now, SAID.spread + pace.gone[0] + held * pace.gone[1], 0.3, glide)
  const spot = SPOTS[target.name]
  return {
    disc: held === undefined ? 0 : run(now, SAID.spread + pace.disc[0] + held * pace.disc[1], 0.6, glide),
    miss: lost === undefined ? 0 : run(now, SAID.nine + pace.dash[0] + lost * pace.dash[1], 0.5),
    pulse: spot === undefined ? 1 : keyed([1, peak, 1], run(now, spot, 0.7, EASE.inOut)),
    wash: wash === undefined ? 0 : run(now, SAID.ten + pace.wash[0] + wash * pace.wash[1], 0.5, glide) * (1 - leave)
  }
}

/**
 * The targets standing off the chart's first axis, west to east, whose marks
 * fly in on the widening.
 */
export const FAR = TARGETS.filter(target => target.far).toSorted((a, b) => a.longitude - b.longitude)
