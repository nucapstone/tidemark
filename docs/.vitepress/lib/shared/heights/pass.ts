import type { Point } from '@tidemark/kit/drawing'
import { useMemoize } from '@vueuse/core'

import shipped                                 from '../../rendered/example.json' with { type: 'json' }
import { recent }                              from './recent.ts'
import { type Reduced, type Reduction, reduced } from './reduction.ts'
import { HEIGHTS }                             from './schemas.ts'

export { type Reduced, type Reduction, kept, reduced } from './reduction.ts'

/**
 * One sample of the pass, meaning where it sits east and north of the gauge,
 * its distance from the gauge, and its distance across the swath, all in
 * meters, the line it was measured on, its height above the ellipsoid and its
 * random error in meters, its surface type, its distance to the OpenStreetMap
 * coastline, and how far its cell reaches toward each neighbor along its line.
 */
export interface Sample {
  coast    : number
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
 * One gauge's pass as `Example.document` in `tidemark.sources.swot.example`
 * writes it, the shape of every document `docs:render` writes for the page.
 */
export type Document = typeof shipped

/**
 * One pass at one gauge, read from its document: the pass without its
 * samples, the settings the widget opens on, the default `tidemark run` takes
 * for each, how many resamples the bootstrap draws, every sample the document
 * gathers, which leaves out each one over land, each cell reaching halfway to
 * its neighbor on either side along its line and never past half a pixel,
 * and every surface type a sample sits over, in alphabetical order.
 */
export class Gauged {
  readonly pass      : {
    cycle   : number
    day     : string
    edge    : number
    gauge   : string
    grid    : { cross: Point, line: Point, origin: Point }
    number  : number
    radius  : number
    station : string
  }

  readonly defaults  : Settings
  readonly resamples : number
  readonly samples   : readonly Sample[]
  readonly surfaces  : readonly string[]

  /**
   * The pass reduced under `settings` by `reduced`, made once for each coast
   * distance, radius, reduction, and list of surfaces whatever its `fewest`,
   * and held among the `HELD` reductions read or made most recently, as
   * `recent` keeps them.
   */
  readonly reductionOf = useMemoize(
    (settings: Settings): Reduced => reduced(this.selected(settings).usable, settings.reduction, this.resamples),
    {
      cache  : recent<Reduced>(HELD),
      getKey : ({ coast, radius, reduction, surfaces }) => JSON.stringify([coast, radius, reduction, surfaces])
    }
  )

  constructor(document: Document) {
    const { cross, line, origin } = document.grid
    this.pass = {
      cycle   : document.cycle,
      day     : document.day,
      edge    : document.edge,
      gauge   : document.gauge,
      grid    : { cross: paired(cross), line: paired(line), origin: paired(origin) },
      number  : document.number,
      radius  : document.radius,
      station : document.station
    }
    const { reduction, resamples, ...defaults } = document.defaults
    this.defaults  = { ...defaults, reduction: reduction as Reduction }
    this.resamples = resamples
    this.samples   = celled(document)
    this.surfaces  = [...new Set(this.samples.map(sample => sample.surface))].toSorted()
  }

  /**
   * The corners of a sample's cell, east and north of the gauge in meters,
   * reaching half a line either way along the track and as far as `left` and
   * `right` across it.
   */
  cell(sample: Sample): Point[] {
    const [lineEast, lineNorth]   = this.pass.grid.line
    const [crossEast, crossNorth] = this.pass.grid.cross
    return [[-1, -sample.left], [1, -sample.left], [1, sample.right], [-1, sample.right]].map(([along, across]) => [
      sample.east + along! * lineEast / 2 + across! * crossEast,
      sample.north + along! * lineNorth / 2 + across! * crossNorth
    ])
  }

  /**
   * The swath's outer edge as a line, east and north of the gauge in meters,
   * from a line before the pass's first to one after its last.
   */
  edge(): [Point, Point] {
    const lines = this.samples.map(sample => sample.line)
    return [Math.min(...lines) - 20, Math.max(...lines) + 20].map(line => this.placed(line, this.pass.edge)) as [Point, Point]
  }

  /**
   * Separates out the samples within the radius `settings` names, then those
   * among them over a surface it admits and at least its coast distance out
   * to sea, where a coast distance of zero keeps every sample, as
   * `Samples.nearby` in `tidemark.sources.swot.samples` keeps one.
   */
  selected({ coast, radius, surfaces }: Settings): Selected {
    const within = this.samples.filter(sample => sample.distance <= radius)
    const usable = within.filter(sample =>
      surfaces.includes(sample.surface)
      && (!coast || sample.coast >= coast))
    return { usable, within }
  }

  /**
   * Where `line` and `cross` meters across the swath sit east and north of
   * the gauge, through the grid the document fits.
   */
  private placed(line: number, cross: number): Point {
    const { cross: across, line: along, origin } = this.pass.grid
    return [origin[0] + line * along[0] + cross * across[0], origin[1] + line * along[1] + cross * across[1]]
  }
}

/**
 * The pass the page opens on, at the gauge `Example.STATION` names.
 */
export const OPENING = new Gauged(shipped)

/**
 * The opening pass without its samples.
 */
export const PASS = OPENING.pass

/**
 * The settings the widget opens on, the default `tidemark run` takes for each.
 */
export const DEFAULTS: Settings = OPENING.defaults

/**
 * How many resamples the bootstrap draws, the default `tidemark run` takes.
 */
export const RESAMPLES = OPENING.resamples

/**
 * Every sample of the opening pass the document gathers.
 */
export const SAMPLES: readonly Sample[] = OPENING.samples

/**
 * Every surface type a sample of the opening pass sits over, in alphabetical
 * order.
 */
export const SURFACES: readonly string[] = OPENING.surfaces

/**
 * The opening pass reduced under `settings`, which slide 6 of the talk and
 * the visual cards read, as `Gauged.reductionOf` makes it.
 */
export const reductionOf = OPENING.reductionOf

/**
 * The corners of a sample's cell on the opening pass, as `Gauged.cell`
 * places them.
 */
export const cell = (sample: Sample): Point[] => OPENING.cell(sample)

/**
 * The opening pass's samples within the radius and those meeting every
 * condition, as `Gauged.selected` keeps them.
 */
export const selected = (settings: Settings): Selected => OPENING.selected(settings)

/**
 * A length in meters as the uncertainties write it, in centimeters to two
 * places, and none where a reduction states none.
 */
export const centimeters = (meters: number | null): string => meters === null ? 'none' : `${(meters * 100).toFixed(2)} cm`

/**
 * Every sample of `document`, each with the reach of its cell toward the
 * neighbor before it and after it on its line.
 */
function celled({ samples }: Document): Sample[] {
  const all: Sample[] = samples.height.map((height, at) => ({
    coast    : samples.coast[at]!,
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
 * The first two of `values` as a point.
 */
function paired(values: readonly number[]): Point {
  return [values[0]!, values[1]!]
}
