import * as svg       from '@tidemark/kit/drawing'
import { leastIndex } from 'd3-array'

import { PLACED } from './passes.ts'

/**
 * The layout the figure sets out at, a phone's column, a tablet's, or a
 * desktop's.
 */
export type Tier = (typeof TIERS)[number]

/**
 * The layouts from the narrowest, and the widths in pixels from which the
 * tablet's and the desktop's take over.
 */
const FROM  = { mid: 560, wide: 1000 } as const
const TIERS = ['narrow', 'mid', 'wide'] as const

/**
 * Picks the value for `tier` from the three given, narrowest first.
 */
export const by = <Value>(tier: Tier, narrow: Value, mid: Value, wide: Value): Value =>
  tier === 'narrow' ? narrow : tier === 'mid' ? mid : wide

/**
 * The layout a figure `across` pixels wide sets out at.
 */
const tierOf = (across: number, from = FROM): Tier =>
  across < from.mid ? 'narrow' : across < from.wide ? 'mid' : 'wide'

/**
 * The plot and the well share a vertical scale from −2.2 to +2.8 meters.
 * Reserve room above the scale for the house and below it for the phase.
 */
export function layoutOf(width: number) {
  const tier   = tierOf(width)
  const across = Math.max(270, width - by(tier, 30, 40, 40))
  const top    = 62
  const height = by(tier, 280, 310, 312)
  const foot   = top + height
  const left   = by(tier, 40, 46, 52)
  const pier   = left + by(tier, 10, 5, 5)
  const edge   = pier + by(tier, 30, 46, 58)
  const well   = edge + by(tier, 7, 11, 14)
  const end    = well + by(tier, 34, 44, 50)
  const start  = end + by(tier, 11, 18, 22)
  const right  = across - by(tier, 10, 16, 20)
  const x      = (phase: number): number => Number(svg.fmt(svg.lerp(start + 8, right - 8, phase)))
  const y      = (cm: number): number => Number(svg.fmt(foot - (cm + 220) / 500 * height))
  const dots   = PLACED.map(({ phase, trace }) => [x(phase), y(trace.height)] as const)
  return {
    across, dots, edge, end, foot, height, left, pier, right, start, tier, top, well, x, y,
    nearest: (point: svg.Point): number => leastIndex(dots, dot => svg.distance(dot, point))!
  }
}

export type Layout = ReturnType<typeof layoutOf>
