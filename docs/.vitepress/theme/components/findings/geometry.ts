import * as svg             from '@tidemark/kit/drawing'
import { extent, quantile } from 'd3-array'

import type { Traced } from '../../../lib/shared/findings/gauges.ts'
import * as found      from '../../../lib/shared/findings/traces.ts'

/**
 * How tall the staff stands, where its board and the loupe start and end
 * down it, where the board runs across, and where the rug of every pass's
 * level stands beside it, in pixels.
 */
export const TALL          = 270
export const [TOP, BOTTOM] = [16, TALL - 22]
export const BOARD         = { left: 30, right: 54 }
export const RUG           = BOARD.right + 4

/**
 * Bounds the staff for a gauge from the lowest and highest the gauge read
 * across every pass, opened out to whole decimeters with one more either
 * side, so the staff holds still from one pass to the next.
 */
function rangeOf(one: Traced): readonly [number, number] {
  const [low, high] = extent(one.passes, trace => trace.level) as [number, number]
  return [Math.floor(low / 10) * 10 - 10, Math.ceil(high / 10) * 10 + 10]
}

/**
 * Sizes the loupe for a gauge as a whole, how many centimeters either side
 * of the middle of its two lines it shows and the step between the marks of
 * its rule, both fixed for the gauge so the rule never changes its marks.
 */
function baseHalf(one: Traced): { half: number, step: number } {
  const most = quantile(one.passes, 0.9, trace => Math.abs(trace.residual - one.usual)) ?? 8
  const half = svg.clamp(Math.ceil(most / 2) * 2 + 4, 8, 40)
  return { half, step: half > 24 ? 10 : half > 10 ? 5 : 2 }
}

/**
 * Draws a water surface from `left` to `right` at the origin as a low swell
 * of two crests `crest` pixels high.
 */
export function swell(left: number, right: number, crest: number): string {
  const span = svg.fmt((right - left) / 4)
  return `M${left},0 q${svg.fmt((right - left) / 8)},${-crest} ${span},0 t${span},0 t${span},0 t${span},0`
}

/**
 * Places everything the staff and its loupe draw for one pass: the gauge's
 * level, SWOT's height, and the residual, the staff's range and scale, the
 * loupe's span, rule, and scale, and where the bracket and its number stand.
 */
export function geometryOf(one: Traced, trace: found.Trace, width: number) {
  const { heights, level: gauge, residual } = found.standsOf(trace)
  const swot   = heights[4]
  const [lo, hi] = rangeOf(one)
  const { half: base, step } = baseHalf(one)
  const half   = Math.max(base, Math.abs(residual) * 0.7 + 3)
  const middle = (swot + gauge) / 2
  const loupe  = { left: Math.max(RUG + 34, Math.round(width * 0.34)), right: width - 2 }
  const k      = (BOTTOM - TOP) / (2 * half)
  const lift   = TOP + (middle + half) * k
  const ys     = (value: number): number => svg.lerp(TOP, BOTTOM, (hi - value) / (hi - lo))
  const yl     = (value: number): number => lift - value * k
  return {
    bracket : Math.min(loupe.right - 72, loupe.left + 104),
    clamped : (value: number): number => svg.clamp(yl(value), TOP, BOTTOM),
    gauge,
    half,
    hi,
    k,
    lift,
    lo,
    loupe,
    marks  : svg.range(Math.ceil((lo - 80) / step) * step, hi + 80, step),
    number : Math.abs(yl(swot) - yl(gauge)) >= 26
      ? (yl(swot) + yl(gauge)) / 2 + 7
      : Math.min(yl(swot), yl(gauge)) - 7,
    one,
    residual,
    step,
    swot,
    spread : trace.uncertainty,
    up     : swot >= gauge,
    window : { bottom: ys(middle - half), top: ys(middle + half) },
    yl,
    ys
  }
}

/**
 * Everything the staff and its loupe are placed by for one pass.
 */
export type Geometry = ReturnType<typeof geometryOf>

