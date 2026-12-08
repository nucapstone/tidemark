import * as svg   from '@tidemark/kit/drawing'
import { extent } from 'd3-array'

import * as gauges from '../../../lib/shared/findings/gauges.ts'
import { type Bands, HOURLY_KNOWN, bandedHours } from '../../../lib/shared/findings/hourly.ts'
import * as found  from '../../../lib/shared/findings/traces.ts'

export type Trace = found.Trace

type Layout = 'mid' | 'narrow' | 'wide'

/**
 * Portland's passes, oldest first, and the offset and spread of those the
 * screen keeps.
 */
export const ONE    = gauges.tracedOf(found.PORTLAND)
export const PASSES = ONE.passes
export const KEPT   = PASSES.filter(trace => !trace.screened)
export const OFFSET = found.offsetOf(PASSES)
export const SPREAD = found.spreadOf(found.keptOf(PASSES))
export const UPPER  = OFFSET + SPREAD.mad
export const LOWER  = OFFSET - SPREAD.mad

const DAY    = 864e5
const FIRST  = Date.parse(PASSES[0]!.time) - 25 * DAY
const LAST   = Date.parse(PASSES.at(-1)!.time) + 25 * DAY
export const DATE  = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' })
export const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC', year: 'numeric' })
export const YEARS = [...new Set(PASSES.map(trace => new Date(trace.time).getUTCFullYear()))]

/**
 * The reach of the tide's axis in centimeters, from the lowest to the
 * highest of NOAA's hourly levels and the heights at the passes, and of the
 * residuals' axis, in whole centimeters either side of the surface.
 */
export const [TIDE_LO, TIDE_HI] = extent([
  ...HOURLY_KNOWN,
  ...PASSES.map(trace => trace.height)
]) as [number, number]
export const GAP                = { high: 20, low: -6 } as const

/**
 * What each layout sets in pixels: the most passes the window opens, the
 * margin left of the plot, the tide's height, the gap from the tide to the
 * loupe, the loupe's height, and how wide its right gutter runs.
 */
const LAYOUTS: Readonly<Record<Layout, {
  readonly count: number
  readonly gap: number
  readonly left: number
  readonly lens: number
  readonly rug: number
  readonly tide: number
}>> = {
  mid    : { count: 14, gap: 88, left: 56, lens: 210, rug: 56, tide: 160 },
  narrow : { count: 8,  gap: 72, left: 48, lens: 190, rug: 36, tide: 130 },
  wide   : { count: 22, gap: 88, left: 56, lens: 230, rug: 84, tide: 180 }
}

export const timeOf = (trace: Trace): number => Date.parse(trace.time)
const layoutOf = (width: number): Layout => width < 520 ? 'narrow' : width < 920 ? 'mid' : 'wide'
const scaleOf = (lo: number, hi: number, top: number, bottom: number) => (value: number): number =>
  svg.lerp(bottom, top, (svg.clamp(value, lo, hi) - lo) / (hi - lo))

/**
 * The pass whose instant falls nearest `time`.
 */
export const nearest = (time: number): number => PASSES.reduce(
  (best, trace, index) => Math.abs(timeOf(trace) - time) < Math.abs(timeOf(PASSES[best]!) - time) ? index : best,
  0
)

/**
 * Everything one frame of the drawing is laid out from, the window's passes
 * from `first`, and where each place along the tide, in the loupe, and in the
 * rug stands.
 */
export interface Frame {
  readonly at        : (x: number) => number
  readonly count     : number
  readonly first     : number
  readonly gapY      : (value: number) => number
  readonly layout    : Layout
  readonly left      : number
  readonly lensB     : number
  readonly lensRight : number
  readonly lensT     : number
  readonly lensX     : (index: number) => number
  readonly opened    : readonly Trace[]
  readonly right     : number
  readonly rugR      : number
  readonly slot      : number
  readonly span      : readonly [first: number, last: number]
  readonly tall      : number
  readonly tideH     : number
  readonly tideY     : (value: number) => number
  readonly wide      : number
  readonly x         : (time: number) => number
}

/**
 * Lays the drawing out across `width` pixels with the window's first pass at
 * index `start`, or on the latest passes where none is given.
 */
export function frameOf(width: number, start: number | null): Frame {
  const wide      = Math.max(width, 280)
  const layout    = layoutOf(wide)
  const { gap, left, lens, rug, tide: tideH } = LAYOUTS[layout]
  const count     = Math.min(LAYOUTS[layout].count, PASSES.length)
  const first     = svg.clamp(start ?? PASSES.length - count, 0, PASSES.length - count)
  const right     = wide - 4
  const lensT     = tideH + gap
  const lensB     = lensT + lens
  const lensRight = right - rug
  const slot      = (lensRight - left) / count
  const opened    = PASSES.slice(first, first + count)
  return {
    at      : px => FIRST + (px - left) / (right - left) * (LAST - FIRST),
    count,
    first,
    gapY    : scaleOf(GAP.low, GAP.high, lensT + 8, lensB - 8),
    layout,
    left,
    lensB,
    lensRight,
    lensT,
    lensX   : index => left + slot * (index + 0.5),
    opened,
    right,
    rugR    : lensRight + rug - 4,
    slot,
    span    : [timeOf(opened[0]!), timeOf(opened.at(-1)!)],
    tall   : lensB + 30,
    tideH,
    tideY   : scaleOf(TIDE_LO, TIDE_HI, 28, tideH),
    wide,
    x       : time => svg.lerp(left, right, (time - FIRST) / (LAST - FIRST))
  }
}

const BANDS = new Map<string, Bands>()

/**
 * The lowest and the highest of NOAA's hourly levels across each pixel from
 * `left` to `right`, which the tide draws as a band.
 */
export function bandOf({ at, left, right }: Frame): Bands {
  const key = `${left} ${right}`
  const kept = BANDS.get(key)
  if (kept) return kept
  const band = bandedHours(at(left), at(right), Math.ceil(right - left) + 1)
  BANDS.set(key, band)
  return band
}
