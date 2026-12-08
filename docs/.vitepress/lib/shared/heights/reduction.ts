import { deviation }            from 'd3-array'
import { randomInt, randomLcg } from 'd3-random'

import { HEIGHTS }        from './schemas.ts'
import { median, spread } from './statistics.ts'

/**
 * How the samples of a pass reduce to one height, the median alone, or the
 * median after `clip_deviations` in `tidemark.analysis.pipeline.config` drops
 * every sample past two standard deviations.
 */
export type Reduction = 'clipped' | 'median'

/**
 * One height a pass gives at its gauge, beside the samples it rests on.
 * `kept` marks each usable sample the reduction keeps, `spread` is their
 * standard deviation read through the median absolute deviation, and each
 * uncertainty is in meters, `swot` empty where no sample states its random
 * error.
 */
export interface Reduced {
  readonly analytic  : number
  readonly bootstrap : number
  readonly count     : number
  readonly height    : number
  readonly kept      : readonly boolean[]
  readonly spread    : number
  readonly swot      : number | null
}

/**
 * What a reduction reads of one sample, its height above the ellipsoid and its
 * random error, both in meters.
 */
export interface Measured {
  readonly error  : number | null
  readonly height : number
}

/**
 * How many pixels of the Unsmoothed file share one resolution cell, since each
 * pixel of 250 meters is a quarter of a cell of 500 meters (JPL D-56407
 * §4.1.3), so a quarter of the samples count as independent.
 */
const OVERSAMPLED = 4

/**
 * Marks each of `heights` that `reduction` keeps, every one for the median and
 * for the clipped reduction only those within two standard deviations of their
 * median.
 */
export function kept(heights: readonly number[], reduction: Reduction): boolean[] {
  if (reduction === 'median') return heights.map(() => true)
  const middle = median(heights)
  const reach  = 2 * spread(heights)
  return heights.map(height => Math.abs(height - middle) <= reach)
}

/**
 * Reduces the usable samples `usable` of a pass to one height, by the rules
 * `Gathered.reduced` in `tidemark.sources.swot.heights` keeps. Every
 * uncertainty reads a quarter of the samples as independent, as
 * `OVERSAMPLED` sets out. The analytic and the product's own scale a spread
 * by √(π/2) over the root of the independent samples. The bootstrap takes
 * the standard error of the reduction over `resamples` resamples of every
 * usable sample, scaled by the root of the count over the independent
 * samples, drawing from a generator seeded with `seed`.
 *
 * Args:
 *   usable    : The samples that meet every condition.
 *   reduction : The reduction the height takes.
 *   resamples : How many resamples the bootstrap draws.
 *   seed      : The seed the bootstrap's generator starts from.
 */
export function reduced(usable: readonly Measured[], reduction: Reduction, resamples: number, seed = HEIGHTS.seed): Reduced {
  const heights     = usable.map(sample => sample.height)
  const marked      = kept(heights, reduction)
  const held        = usable.filter((_, at) => marked[at])
  const values      = held.map(sample => sample.height)
  const independent = values.length / OVERSAMPLED
  const sigma       = spread(values)
  const scale       = Math.sqrt(Math.PI / 2 / independent)
  const errors      = held.flatMap(sample => sample.error === null ? [] : [sample.error])
  const draw        = randomInt.source(randomLcg(seed))(heights.length)
  const draws       = Array.from({ length: resamples }, () => {
    const drawn = Array.from(heights, () => heights[draw()]!)
    const mask  = kept(drawn, reduction)
    return median(drawn.filter((_, at) => mask[at]))
  })
  return {
    analytic  : scale * sigma,
    bootstrap : deviation(draws)! * Math.sqrt(OVERSAMPLED),
    count     : values.length,
    height    : median(values),
    kept      : marked,
    spread    : sigma,
    swot      : errors.length > 0 ? scale * median(errors) : null
  }
}
