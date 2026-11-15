import shipped from '../../rendered/spreads.json' with { type: 'json' }

import { rowsOf } from '../common/columns.ts'
import { LEVELS } from '../command/sentences.ts'

/**
 * A condition the spread figure bins the samples by, one panel apiece.
 */
export type Condition = (typeof CONDITIONS)[number]

/**
 * One bin of one condition, beside the spread of its samples with the
 * product's last correction applied and with it left out, either empty where
 * the bin rests on too few passes.
 */
export interface Bin {
  readonly applied  : Spread | undefined
  readonly bin      : string
  readonly leftOut  : Spread | undefined
}

/**
 * One product, the key the spreads file names it by beside the words it reads
 * under and the correction it leaves for last.
 */
export interface Product {
  readonly correction : string
  readonly key        : string
  readonly label      : string
}

/**
 * How far the good samples of every gauge depart from their gauge's median in
 * one bin of one condition, as `tidemark measure` ships it, the median
 * absolute deviation in centimeters, the share beyond three of them as a
 * percentage, and the gauges, passes, and samples behind it.
 */
export interface Spread {
  readonly beyond    : number
  readonly bin       : string
  readonly condition : string
  readonly corrected : boolean
  readonly file      : string
  readonly gauges    : number
  readonly level     : string
  readonly mad       : number
  readonly passes    : number
  readonly samples   : number
}

/**
 * The words each condition's panel is titled by, beside the axis title naming
 * what its bins measure.
 */
export const AXES: Readonly<Record<Condition, { title: string, x: string }>> = {
  coast       : { title: 'Distance to the coast', x: 'How far the sample sits out to sea, km' },
  cross_track : { title: 'Distance from the ground track', x: 'How far the sample sits across the swath, km' },
  nearest     : { title: 'Minutes to the nearer reading', x: 'Minutes from the pass to the nearer gauge reading' },
  waves       : { title: 'Wave height', x: 'The wave height SWOT measured at the sample, m' }
}
export const CONDITIONS = ['cross_track', 'coast', 'nearest', 'waves'] as const
/**
 * The correction each level leaves for last, which the figure draws applied
 * and left out, the Level 3 calibration and the Level 2 crossover correction.
 */
const CORRECTIONS: Readonly<Record<string, string>> = { l2: 'crossover correction', l3: 'calibration' }
/**
 * The unit each condition's bins are measured in, and how many of the
 * spreads file's units make one, as the coast's meters make a kilometer.
 */
const UNITS: Readonly<Record<Condition, { per: number, unit: string }>> = {
  coast       : { per: 1000, unit: 'km' },
  cross_track : { per: 1, unit: 'km' },
  nearest     : { per: 1, unit: 'min' },
  waves       : { per: 1, unit: 'm' }
}
/**
 * The steps a tick on a log axis may fall on, in centimeters.
 */
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
/**
 * Every bin of every condition `tidemark measure` shipped, the processing
 * baseline left out.
 */
export const SPREADS: readonly Spread[] = rowsOf(shipped.spreads)
/**
 * Every product the spreads file holds a bin of, Level 3 first.
 */
export const PRODUCTS: readonly Product[] = productsIn(SPREADS)

/**
 * The key a product's rows go under, its level and its file.
 */
export function productOf(row: Pick<Spread, 'file' | 'level'>): string {
  return `${row.level} ${row.file}`
}

/**
 * Every product `rows` hold a row of, Level 3 first, each beside the words it
 * reads under and the correction it leaves for last.
 */
export function productsIn(rows: readonly Pick<Spread, 'file' | 'level'>[]): Product[] {
  return [...new Set(rows.map(productOf))]
    .toSorted((a, b) => b.localeCompare(a))
    .map(key => {
      const [level, file] = key.split(' ') as [string, string]
      return { correction: CORRECTIONS[level] ?? 'correction', key, label: `${LEVELS[level]?.name ?? level} ${file}` }
    })
}

/**
 * The two edges of a bin the spreads file names as an interval, each as the
 * file writes it.
 */
const edgesOf = (bin: string): { high?: string, low?: string } | undefined =>
  /^\[(?<low>[^,]+), (?<high>[^)]+)\)$/u.exec(bin)?.groups

/**
 * The lower edge of a bin the spreads file names as an interval, `-Infinity`
 * for one opening below every value.
 */
function edgeOf(bin: string): number {
  const opened = edgesOf(bin)?.low
  return opened === undefined || opened === '-inf' ? Number.NEGATIVE_INFINITY : Number(opened)
}

/**
 * Every bin of `condition` for `product`, ordered from its lowest edge, each
 * beside its spread with the correction applied and left out.
 */
export function binsOf(product: string, condition: Condition): Bin[] {
  const held = SPREADS.filter(spread => productOf(spread) === product && spread.condition === condition)
  return [...new Set(held.map(spread => spread.bin))]
    .toSorted((a, b) => edgeOf(a) - edgeOf(b))
    .map(bin => ({
      applied : held.find(spread => spread.bin === bin && spread.corrected),
      bin,
      leftOut : held.find(spread => spread.bin === bin && !spread.corrected)
    }))
}

/**
 * How a bin of `condition` reads, an interval of the condition's unit,
 * opening on `<` for one with no lower edge and on `≥` for one with no upper
 * edge, and naming the unit unless `bare`, as under an axis whose title
 * names it.
 */
export function binNamed(condition: Condition, bin: string, { bare = false } = {}): string {
  const edges = edgesOf(bin)
  if (!edges) return bin
  const { per, unit } = UNITS[condition]
  const said  = (edge: string): string => String(Math.round(Number(edge) / per * 100) / 100)
  const named = (interval: string): string => bare ? interval : `${interval} ${unit}`
  if (edges.low === '-inf') return named(`<${said(edges.high!)}`)
  if (edges.high === 'inf') return named(`≥${said(edges.low!)}`)
  return named(`${said(edges.low!)}–${said(edges.high!)}`)
}

/**
 * The spread of every good sample of `product` pooled into one bin, with the
 * correction applied where `corrected`.
 */
export const pooledOf = (product: string, corrected: boolean): Spread | undefined =>
  SPREADS.find(spread =>
    productOf(spread) === product && spread.condition === 'all' && spread.corrected === corrected)

/**
 * The ticks of a log axis running from `low` to `high` centimeters, every step
 * of `STEPS` between them.
 */
export const ticksOf = (low: number, high: number): number[] => STEPS.filter(step => step >= low && step <= high)
