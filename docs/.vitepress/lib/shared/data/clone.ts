import { capitalize } from 'vue'

import { listed }                         from '../common/listed.ts'
import { type PaletteName, hued, swatch } from '../identity/palette.ts'
import { HOLDINGS, type Holding, PUBLISHERS, type Publisher } from './holdings.ts'

/**
 * One side of the comparison, as the instrument that measures it, the kinds of
 * data built from what it measures, those a fetch writes ahead of those the
 * package ships, and the services those are built from.
 */
export interface Chain {
  holdings   : readonly Holding[]
  measured   : string
  publishers : readonly Publisher[]
  side       : string
  title      : string
}

/**
 * What a part standing on one side of the comparison hands the parts it holds:
 * the side, and the custom properties holding that side's hue as a mark shows
 * it, as the palette declares it, and as words take it.
 */
export interface Sided {
  'data-side' : string
  'style'     : Readonly<Record<string, string>>
}

/**
 * One step a reader takes to fill a fresh clone, meaning its name, the
 * commands it runs, what it fills, and every kind of data a fetch writes that
 * the clone holds once the step is taken.
 */
export interface Step {
  fills : string
  holds : readonly string[]
  runs  : readonly string[]
  title : string
}

/**
 * The stamp a tile of the clone takes, by whether the release ships its data.
 */
export type Stamped = Readonly<Record<'false' | 'true', string>>

/**
 * The words the figure of a fresh clone sets beside the facts it reads: the
 * instrument each side of the comparison reads, where its data starts, and the
 * palette color it is drawn in, the name of each step a fetch takes, the stamp
 * on a place a clone ships and on one a fetch fills, and what an empty place
 * says.
 */
export const CLONE = {
  blank   : 'Empty until it is fetched',
  stamped : { false: 'Fetched', true: 'Shipped' },
  steps   : { passes: 'Fetch the passes', series: 'Fetch the gauges' } as Readonly<Record<string, string>>,

  sides: {
    gauge     : { hue: 'celadon', measured: 'Maine’s tide gauges', title: 'From the pier' },
    satellite : { hue: 'apricot', measured: 'The SWOT satellite', title: 'From orbit' }
  } as Readonly<Record<string, { hue: PaletteName, measured: string, title: string }>>
} as const
/**
 * Every kind of data a fetch writes into a fresh clone, in the order a reader
 * runs the fetches.
 */
export const FETCHED: readonly Holding[] = HOLDINGS.filter(holding => !holding.ships)
/**
 * The commands a reader runs for each kind of data and each service, under its
 * key.
 */
export const RUNS: ReadonlyMap<string, readonly string[]> = new Map([
  ...HOLDINGS.map(holding => [holding.key, holding.runs] as const),
  ...PUBLISHERS.map(publisher => [publisher.key, publisher.runs] as const)
])
/**
 * Each side of the comparison, the gauge's first, as the shelf sets them out.
 */
export const CHAINS: readonly Chain[] = Object.entries(CLONE.sides).map(([side, { measured, title }]) => {
  const holdings = HOLDINGS.filter(holding => holding.side === side).toSorted((one, two) => Number(one.ships) - Number(two.ships))
  return {
    holdings   : holdings,
    measured   : measured,
    publishers : PUBLISHERS.filter(publisher => holdings.some(holding => holding.built.includes(publisher.key))),
    side       : side,
    title      : title
  }
})
/**
 * What a part standing on each side of the comparison hands the parts it
 * holds, under the side.
 */
export const SIDED: Readonly<Record<string, Sided>> = Object.fromEntries(Object.entries(CLONE.sides).map(([side, { hue }]) => [side, {
  'data-side' : side,
  'style'     : { ...hued(hue), '--tm-hue-base': swatch(hue) }
}]))

/**
 * The names of those of `holdings` the package ships, or of those a fetch
 * fills where `ships` is false, in the form each takes partway through a
 * sentence.
 */
function namedOf(holdings: readonly Holding[], ships: boolean): string[] {
  return holdings.filter(holding => holding.ships === ships).map(holding => holding.named)
}

/**
 * Says what a service's data becomes, as the kinds a fetch reads from it and
 * the kinds a rebuild reads it for.
 */
export function feeds(publisher: Publisher): string {
  const built   = HOLDINGS.filter(holding => holding.built.includes(publisher.key))
  const fetched = namedOf(built, false)
  const rebuilt = namedOf(built, true)
  const joined  = [
    ...fetched.length > 0 ? [`a fetch reads ${listed(fetched)} from it`] : [],
    ...rebuilt.length > 0 ? [`a rebuild of ${listed(rebuilt)} reads it`] : []
  ].join(', and ')
  return `${capitalize(joined)}.`
}

/**
 * The side a place or a service stands on.
 */
export const sideOf = (key: string): string => CHAINS.find(chain =>
  chain.holdings.some(holding => holding.key === key) || chain.publishers.some(publisher => publisher.key === key))!.side

/**
 * The steps that fill a fresh clone, from cloning it, which brings every kind of
 * data the package ships, through each fetch.
 *
 * Args:
 *   clone: The command that clones the repository.
 */
export const stepsOf = (clone: string): Step[] => [
  {
    fills : `Ships ${listed(namedOf(HOLDINGS, true))}`,
    holds : [],
    runs  : [clone],
    title : 'Clone'
  },
  ...FETCHED.map((holding, index) => ({
    fills : `Fills ${holding.named} under \`${holding.place}\``,
    holds : FETCHED.slice(0, index + 1).map(one => one.key),
    runs  : holding.runs,
    title : CLONE.steps[holding.key]!
  }))
]
