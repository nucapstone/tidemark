/**
 * What slide 11 reads: where its ledger stands on the stage, the three
 * verdicts it counts and when each draws, and the columns the verdicts fold
 * into once the floor's plot takes the room.
 */
import { SAID } from './tried-said.ts'

export const LAY = { bar: 330, cell: 10, left: 80, ribbon: 420, text: 466, width: 30 } as const

/**
 * The picture and figure columns of a row before the fold: the picture from
 * `x0` to `x1`, the figure and tag at `fig`, the locator tile at `map`.
 */
export const COL = { fig: 976, map: 1340, x0: 750, x1: 950 } as const

/**
 * The fold: the verdicts' columns, each verdict's delay in seconds, the
 * baseline they settle on, where the pictures stand under them, how much they
 * grow, how far they rise as they return, and how long the fold runs.
 */
export const FOLD = {
  back: 0.7,
  cols: [96, 586, 1076],
  delay: [0.1, 0.26, 0.64],
  grow: 1.15,
  length: 2.4,
  picture: 420,
  rise: 16,
  verdict: 336
} as const

/**
 * The floor's plot: zero's height, a centimeter's, the shared error, and the
 * own error of one anchor, which give e(5) = 0.80 cm.
 */
export const FLOOR = { cm: 238, own: 1.479, shared: 0.45, zero: 872 } as const

export interface Row {
  fig: string
  hue: 'apricot' | 'toronto'
  key: 'failed' | 'held' | 'open'
  lane: string
  mid: number
  n: number
  ring: boolean
  station?: string
  tag: string
  tint: string
  verdict: string
  at: number
}

const mix = (pct: number, hue: string): string => `color-mix(in srgb, ${hue} ${pct}%, transparent)`

/**
 * The three verdicts of the 27 judged corrections: how many, where the
 * ribbon's end stands, its tints, the place it pins, and when it draws.
 */
export const ROWS: readonly Row[] = [
  {
    at: SAID.n4 - 0.3,
    fig: '',
    hue: 'toronto',
    key: 'held',
    lane: mix(62, 'var(--tk-toronto)'),
    mid: 300,
    n: 4,
    ring: false,
    station: 'NWLON_8419870',
    tag: 'SEAVEY ISLAND',
    tint: mix(20, 'var(--tk-toronto)'),
    verdict: 'held.'
  },
  {
    at: SAID.n16 - 0.3,
    fig: 'Made it worse',
    hue: 'apricot',
    key: 'failed',
    lane: mix(52, 'var(--tk-apricot)'),
    mid: 452,
    n: 16,
    ring: false,
    tag: 'GNSS · LEVELING',
    tint: mix(14, 'var(--tk-apricot)'),
    verdict: 'failed.'
  },
  {
    at: SAID.n7 - 0.3,
    fig: 'Partner gauges',
    hue: 'toronto',
    key: 'open',
    lane: mix(34, 'var(--tk-toronto)'),
    mid: 604,
    n: 7,
    ring: true,
    station: 'NWLON_8413320',
    tag: 'HELPED BAR HARBOR',
    tint: mix(12, 'var(--tk-toronto)'),
    verdict: 'open.'
  }
]

export { mix }
