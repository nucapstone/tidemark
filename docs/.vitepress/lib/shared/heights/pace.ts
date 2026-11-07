import { clamp } from '@tidemark/kit/drawing'

import type { Sample } from './pass.ts'

/**
 * One moment of a pass's reduction: its radius in meters, the samples within
 * it, the usable ones, the ones the reduction keeps, and the height they give,
 * or none where too few are usable.
 */
export interface Stage {
  height : number | null
  kept   : ReadonlySet<Sample>
  radius : number
  usable : ReadonlySet<Sample>
  within : ReadonlySet<Sample>
}

/**
 * How long the reach ring takes to pass every sample it takes or gives, the
 * shore's front to run out over the radius, and the clipping to run through
 * its samples, in seconds, all on a smoothstep, whose pace never runs past one
 * and a half times its mean, so the samples go at an even rate, and `at`, the
 * share of the time the ease takes to reach `y`.
 */
export const PACE = {
  clip  : 0.6,
  front : 0.6,
  ring  : 0.75,

  at: (y: number): number => 0.5 - Math.sin(Math.asin(1 - 2 * clamp(y)) / 3)
} as const

/**
 * The moment, in seconds from the change, each sample changes from `before`
 * to `after`: as the reach ring passes it where the radius takes it or gives
 * it, as a front runs out from the gauge where a coast distance or a surface
 * does, and in turn where the clipping alone does, those it drops from the
 * farthest off the height first and those it takes back from the nearest.
 */
export function moments(before: Stage, after: Stage): Map<Sample, number> {
  const timed   = new Map<Sample, number>()
  const clipped = [] as Sample[]
  const [from, to] = [before.radius, after.radius]
  for (const sample of new Set([...before.within, ...after.within])) {
    if (before.within.has(sample) !== after.within.has(sample)) {
      timed.set(sample, PACE.ring * PACE.at(Math.abs(from - sample.distance) / Math.abs(from - to)))
    } else if (before.usable.has(sample) !== after.usable.has(sample)) {
      timed.set(sample, PACE.front * PACE.at(sample.distance / to))
    } else if (before.kept.has(sample) !== after.kept.has(sample)) {
      clipped.push(sample)
    }
  }
  const off = (sample: Sample): number => before.kept.has(sample)
    ? -Math.abs(sample.height - (before.height ?? 0))
    : Math.abs(sample.height - (after.height ?? 0))
  clipped.toSorted((one, other) => off(one) - off(other))
    .forEach((sample, place) => timed.set(sample, PACE.clip * PACE.at((place + 0.5) / clipped.length)))
  return timed
}
