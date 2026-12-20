/**
 * The seventeen low-cost targets slide 9 reads: each one's offset and spread
 * in centimeters, less SWOT's median anchor offset, from the site's Summary
 * table, with its region and where it stands, and the chart's axis as it
 * widens to hold the far four.
 */
import { clamp } from '@tidemark/kit/drawing'

import { EASE, run } from './timeline.ts'

/**
 * The regions' names in the order a target's `region` indexes them, each with
 * the custom property of the hue its marks take.
 */
export const REGIONS = [
  { hue: '--tm-celadon', name: 'SOUTHERN' },
  { hue: '--tm-cashmere', name: 'MIDCOAST' },
  { hue: '--tm-ube', name: 'DOWNEAST' }
] as const

/**
 * One target: its name, how far its offset and its spread stand from SWOT's
 * median anchor offset, the region it lies in, and where it stands.
 */
export interface Target {
  both: boolean
  far: boolean
  inOff: boolean
  latitude: number
  longitude: number
  mad: number
  miss: number
  name: string
  off: number
  region: 0 | 1 | 2
}

const ROWS = [
  ['Apprenticeshop', 4.3, 3.9, 1, -69.1079, 44.1075],
  ['Cape Neddick', 2.9, 3.1, 0, -70.6053, 43.1888],
  ['Chebeague Island', 0.5, 4.3, 0, -70.1265, 43.7163],
  ['East Boothbay', 10.4, 3.6, 1, -69.5837, 43.8651],
  ['Boothbay Harbor', 1.3, 3, 1, -69.64, 43.8423],
  ['Fore River', -5.3, 6.7, 0, -70.31, 43.6614],
  ['Fort Popham', -0.8, 4.4, 1, -69.7849, 43.755],
  ['Jordan’s Pier', -71.3, 3.7, 2, -67.8558, 44.5131],
  ['Kennebunkport', -2.1, 3.2, 0, -70.4733, 43.3496],
  ['Lindsey Brook', -254.7, 77.1, 1, -69.10987, 44.10536],
  ['Machias radar', 5.6, 9.3, 2, -67.4496, 44.7195],
  ['Machias ultrasonic', 3.9, 6.7, 2, -67.4496, 44.7195],
  ['Bath', 4.1, 14.8, 1, -69.8148, 43.8943],
  ['Port Clyde', 0.5, 3.4, 1, -69.2603, 43.9286],
  ['Rockland Landing', 4.5, 2.3, 1, -69.10706, 44.10041],
  ['Stonington', -78.8, 3.6, 2, -68.6629, 44.154],
  ['Jonesport', -47.3, 4.7, 2, -67.595, 44.531]
] as const

export const TARGETS: readonly Target[] = ROWS.map(([name, off, mad, region, longitude, latitude]) => {
  const inOff = Math.abs(off) <= 5
  return {
    both: inOff && mad <= 5,
    far: Math.abs(off) > 20,
    inOff,
    latitude,
    longitude,
    mad,
    miss: Math.abs(off),
    name,
    off,
    region
  }
})

/**
 * The chart's box: the plot's left and right edges, its baseline, and its top.
 */
export const PLOT = { base: 726, left: 200, right: 800, top: 306 } as const
const HALF = 12

/**
 * Where the axis stands once it has widened by `z`, from -12 to +12 cm by 16
 * cm to -262 to +12 cm by 80 cm: the place of an offset and of a spread, and
 * the cm each unit of the plot spans.
 */
export function view(z: number) {
  const lo = -HALF * (262 / HALF) ** z
  const top = 16.15 * (80 / 16.15) ** z
  const kx = (PLOT.right - PLOT.left) / (HALF - lo)
  const ky = (PLOT.base - PLOT.top) / top
  return {
    kx,
    ky,
    sx: (v: number): number => PLOT.right - (HALF - v) * kx,
    sy: (m: number): number => PLOT.base - m * ky
  }
}

export type View = ReturnType<typeof view>

/**
 * The widening's progress at `now`, once it began at `from`.
 */
export const widen = (now: number, from: number): number => run(now, from, 1.6, EASE.inOut)

/**
 * How far a tick `edge` units inside the plot's edge shows: none 20 or more
 * outside, full on it.
 */
export const onPlot = (edge: number): number => clamp((edge + 20) / 20)

/**
 * A figure in centimeters to `digits` places with its sign, a true minus for a
 * negative.
 */
export const signed = (value: number, digits = 1): string =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(digits)}`
