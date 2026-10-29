import type { Point }           from '@tidemark/kit/drawing'
import { useMemoize }           from '@vueuse/core'
import { deviation }            from 'd3-array'
import { randomInt, randomLcg } from 'd3-random'

import shipped            from '../../rendered/example.json' with { type: 'json' }
import { recent }         from './recent.ts'
import { HEIGHTS }        from './schemas.ts'
import { median, spread } from './statistics.ts'

/**
 * How the samples of a pass reduce to one height, as `Reduction` in
 * `tidemark.pipeline.config` names each.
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
 * One sample of the pass, meaning where it sits east and north of the gauge,
 * its distance from the gauge, and its distance across the swath, all in
 * meters, the line it was measured on, its height above the ellipsoid and its
 * random error in meters, its surface type, its distance to the coast, and how
 * far its cell reaches toward each neighbor along its line.
 */
export interface Sample {
  coast    : number | null
  cross    : number
  distance : number
  east     : number
  error    : number | null
  height   : number
  left     : number
  line     : number
  north    : number
  right    : number
  surface  : string
}

/**
 * What a reader sets, as `tidemark run` takes each: the search radius, the
 * coast distance, and the fewest samples in meters and as a count, the
 * reduction, and the surface types a sample may sit over.
 */
export interface Settings {
  coast     : number
  fewest    : number
  radius    : number
  reduction : Reduction
  surfaces  : readonly string[]
}

/**
 * The samples of the pass a reader's settings leave, meaning every sample
 * within the radius and those among them that meet every condition.
 */
export interface Selected {
  usable : readonly Sample[]
  within : readonly Sample[]
}

/**
 * The most reductions `reductionOf` holds, enough for a reader to step the
 * radius and the coast distance each through every setting under both
 * reductions, at about 13 KB a reduction on average and 28 KB at most, where
 * every sample of the pass is usable, so about 3.5 MB at most.
 */
export const HELD = 128
/**
 * How many pixels of the Unsmoothed file share one resolution cell, since each
 * pixel of 250 meters is a quarter of a cell of 500 meters (JPL D-56407
 * §4.1.3), so a quarter of the samples count as independent.
 */
const OVERSAMPLED = 4

/**
 * The pass the page draws, as `Example.document` in `tidemark.swot.example`
 * gathers it, without its samples.
 */
export const PASS = {
  cycle   : shipped.cycle,
  day     : shipped.day,
  edge    : shipped.edge,
  gauge   : shipped.gauge,
  grid    : { cross: paired(shipped.grid.cross), line: paired(shipped.grid.line), origin: paired(shipped.grid.origin) },
  number  : shipped.number,
  radius  : shipped.radius,
  station : shipped.station
}

/**
 * The settings the widget opens on, the default `tidemark run` takes for each.
 */
export const DEFAULTS: Settings = {
  coast     : shipped.defaults.coast,
  fewest    : shipped.defaults.fewest,
  radius    : shipped.defaults.radius,
  reduction : shipped.defaults.reduction as Reduction,
  surfaces  : shipped.defaults.surfaces
}

/**
 * How many resamples the bootstrap draws, the default `tidemark run` takes.
 */
export const RESAMPLES = shipped.defaults.resamples

/**
 * Every sample of the pass the document gathers, which leaves out each one over
 * land, each cell reaching halfway to its neighbor on either side along its
 * line, and never past half a pixel.
 */
export const SAMPLES: readonly Sample[] = celled()

/**
 * Every surface type a sample the widget draws sits over, in alphabetical
 * order.
 */
export const SURFACES: readonly string[] = [...new Set(SAMPLES.map(sample => sample.surface))].toSorted()

/**
 * The pass reduced under `settings` by `reduced`, made once for each coast
 * distance, radius, reduction, and list of surfaces whatever its `fewest`,
 * which slide 6 of the talk and the heights widget both read, and held among
 * the `HELD` reductions read or made most recently, as `recent` keeps them.
 */
export const reductionOf = useMemoize(
  (settings: Settings): Reduced => reduced(selected(settings).usable, settings.reduction, RESAMPLES),
  {
    cache  : recent<Reduced>(HELD),
    getKey : ({ coast, radius, reduction, surfaces }) => JSON.stringify([coast, radius, reduction, surfaces])
  }
)

/**
 * The corners of a sample's cell, east and north of the gauge in meters,
 * reaching half a line either way along the track and as far as `left` and
 * `right` across it.
 */
export function cell(sample: Sample): Point[] {
  const [lineEast, lineNorth]   = PASS.grid.line
  const [crossEast, crossNorth] = PASS.grid.cross
  return [[-1, -sample.left], [1, -sample.left], [1, sample.right], [-1, sample.right]].map(([along, across]) => [
    sample.east + along! * lineEast / 2 + across! * crossEast,
    sample.north + along! * lineNorth / 2 + across! * crossNorth
  ])
}

/**
 * A length in meters as the uncertainties write it, in centimeters to two
 * places, and none where a reduction states none.
 */
export const centimeters = (meters: number | null): string => meters === null ? 'none' : `${(meters * 100).toFixed(2)} cm`

/**
 * The swath's outer edge as a line, east and north of the gauge in meters,
 * from a line before the pass's first to one after its last.
 */
export function edge(): [Point, Point] {
  const lines = SAMPLES.map(sample => sample.line)
  return [Math.min(...lines) - 20, Math.max(...lines) + 20].map(line => placed(line, PASS.edge)) as [Point, Point]
}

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
 * Reduces the usable samples of the pass to one height, by the rules
 * `Gathered.reduced` in `tidemark.swot.heights` keeps. Every uncertainty reads
 * a quarter of the samples as independent, as `OVERSAMPLED` sets out. The analytic
 * and the product's own scale a spread by √(π/2) over the root of the
 * independent samples. The bootstrap takes the standard error of the reduction
 * over `resamples` resamples of every usable sample, scaled by the root of the
 * count over the independent samples, drawing from a generator seeded with
 * `seed`.
 *
 * Args:
 *   usable    : The samples that meet every condition.
 *   reduction : The reduction the height takes.
 *   resamples : How many resamples the bootstrap draws.
 *   seed      : The seed the bootstrap's generator starts from.
 */
export function reduced(usable: readonly Sample[], reduction: Reduction, resamples: number, seed = HEIGHTS.seed): Reduced {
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

/**
 * Separates out the samples within the radius `settings` names, then those
 * among them over a surface it admits and at least its coast distance out to
 * sea, where a coast distance of zero keeps every sample, and a sample whose
 * file states no coast distance is kept, as `Samples.nearby` in
 * `tidemark.swot.samples` keeps one.
 */
export function selected({ coast, radius, surfaces }: Settings): Selected {
  const within = SAMPLES.filter(sample => sample.distance <= radius)
  const usable = within.filter(sample =>
    surfaces.includes(sample.surface)
    && (!coast || sample.coast === null || sample.coast >= coast))
  return { usable, within }
}

/**
 * Every sample as the document gathers it, each with the reach of its cell
 * toward the neighbor before it and after it on its line.
 */
function celled(): Sample[] {
  const { samples } = shipped
  const all: Sample[] = samples.height.map((height, at) => ({
    coast    : samples.coast[at] ?? null,
    cross    : samples.cross[at]!,
    distance : samples.distance[at]!,
    east     : samples.east[at]!,
    error    : samples.error[at] ?? null,
    height   : height,
    left     : HEIGHTS.pixel / 2,
    line     : samples.line[at]!,
    north    : samples.north[at]!,
    right    : HEIGHTS.pixel / 2,
    surface  : samples.surface[at]!
  }))
  for (const line of Map.groupBy(all, sample => sample.line).values()) {
    const row = line.toSorted((one, other) => one.cross - other.cross)
    for (const [at, sample] of row.entries()) {
      if (at > 0) sample.left = Math.min(sample.left, (sample.cross - row[at - 1]!.cross) / 2)
      if (at < row.length - 1) sample.right = Math.min(sample.right, (row[at + 1]!.cross - sample.cross) / 2)
    }
  }
  return all
}

/**
 * Where `line` and `cross` meters across the swath sit east and north of the
 * gauge, through the grid the document fits.
 */
function placed(line: number, cross: number): Point {
  const { cross: across, line: along, origin } = PASS.grid
  return [origin[0] + line * along[0] + cross * across[0], origin[1] + line * along[1] + cross * across[1]]
}

/**
 * The first two of `values` as a point.
 */
function paired(values: readonly number[]): Point {
  return [values[0]!, values[1]!]
}
