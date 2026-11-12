import * as svg                   from '@tidemark/kit/drawing'
import { type VNode, Transition } from 'vue'

import { figure }                        from '../../../lib/shared/common/lengths.ts'
import type { Traced }                   from '../../../lib/shared/findings/gauges.ts'
import * as found                        from '../../../lib/shared/findings/traces.ts'
import { FADED, MOVE, Swap, at, paused } from './figure.tsx'
import { HUES, type Hue }                from './marks.tsx'
import { PHASE, placed, stretched }      from './phases.ts'

/**
 * One step of a panel, from where the height stood to where it stands, its
 * name, and its hue.
 */
interface Row {
  readonly from : number
  readonly hue  : Hue
  readonly name : string
  readonly to   : number
}

/**
 * A panel's axis, its two ends in centimeters, how many centimeters its unit
 * holds, and the unit's name.
 */
interface Range {
  readonly scale : number
  readonly span  : readonly [lo: number, hi: number]
  readonly unit  : string
}

/**
 * The room a panel gives a step's name at its start and its change at its
 * end, the height of one row, and the gap between two panels, in pixels.
 */
const [NAMES, VALUES, ROW, GAP] = [74, 52, 20, 26]

/**
 * Fixes the scales of the three panels for a gauge across its passes, so no
 * axis rescales as the pass changes: the panel in meters holds every pass at
 * the gauge, and the middle panel keeps the widest span any pass needs and
 * pans to center on the pass shown.
 */
function scalesOf(one: Traced): { cms: number, meters: readonly [number, number] } {
  const all = one.passes.map(trace => found.standsOf(trace).heights)
  const cms = Math.max(
    ...all.map(heights => Math.max(...heights.slice(2)) - Math.min(...heights.slice(2)))
  ) + 4
  return {
    cms,
    meters: [
      Math.min(0, ...all.map(heights => heights[0])) - 200,
      Math.max(...all.map(heights => heights[2])) + 200
    ]
  }
}

/**
 * Spans the last panel for one pass from zero through SWOT's height to the
 * residual, on widths doubling from 20 cm with its ends on quarters of the
 * width, so passes whose span fits the same width and quarters share one
 * scale.
 */
function lastOf(swot: number, residual: number): readonly [number, number] {
  const [lo, hi] = [Math.min(0, swot, residual) - 4, Math.max(0, swot, residual) + 4]
  let width = 20
  while (Math.floor(lo / (width / 4)) * (width / 4) + width < hi) width *= 2
  const from = Math.floor(lo / (width / 4)) * (width / 4)
  return [from, from + width]
}

/**
 * Draws one step of a panel at its row `index`: its name, its arrow from
 * where the height stood to where it stands, and its change, each part
 * setting off 40 ms after the row above.
 */
function stepOf(
  row   : Row,
  index : number,
  x     : (value: number) => number,
  range : Range,
  width : number,
  delay : number
): VNode {
  const [from, to] = [x(row.from), x(row.to)]
  const y     = index * ROW + 10
  const goes  = to >= from ? 1 : -1
  const shaft = to - goes * Math.min(5, Math.abs(to - from)) - from
  const lag   = delay + index * 40
  return (
    <g>
      <text class='caps fill-quiet' x={0} y={y + 4}>{row.name}</text>
      <path class={[HUES[row.hue].line, 'stroke-2', MOVE]} d='M0,0 H1'
        style={placed(stretched(from, y, shaft || 0.001, 1), lag)} vector-effect='non-scaling-stroke' />
      <path class={[HUES[row.hue].dot, MOVE]} d='M0,0 l-6,-4 v8 z'
        style={placed(`${at(to, y)} scale(${goes}, 1)`, lag)} />
      <Swap anchor='end' class={['font-numerals text-11 tabular-nums', HUES[row.hue].label]} delay={lag + 160}
        svg text={figure((row.to - row.from) / range.scale, { signed: true })} x={width} y={y + 4} />
    </g>
  )
}

/**
 * Boxes in ink the window `next` the panel beneath magnifies, `tall` pixels
 * high, its box stretched from one unit wide by its transform.
 */
const windowOf = (
  next  : readonly [number, number],
  x     : (value: number) => number,
  tall  : number,
  delay : number
): VNode => (
  <rect class={['veil-ink/6 stroke-ink stroke-1.25', MOVE]} height={tall - 12}
    style={placed(stretched(x(next[0]), -2, Math.max(4, x(next[1]) - x(next[0])), 1), delay)}
    vector-effect='non-scaling-stroke' width={1} y={0} />
)

/**
 * Draws one panel, a row per step with its name at the start, an arrow on
 * the panel's axis from where the height stood to where it stands, and its
 * change at the end, the axis's two ends named beneath and the window the
 * next panel magnifies boxed in ink. Each arrow is a unit shaft and a head
 * carried by transforms toward the new pass, and every number fades on its
 * spot, while a panel `keyed` to its axis fades whole to a new one.
 */
function lensOf(
  rows  : readonly Row[],
  range : Range,
  width : number,
  delay : number,
  next  : readonly [number, number] | null,
  keyed = false
): { body: VNode, tall: number, x: (value: number) => number } {
  const [left, right] = [NAMES, width - VALUES]
  const [lo, hi] = range.span
  const x     = (value: number): number => svg.lerp(left, right, (value - lo) / (hi - lo))
  const tall  = rows.length * ROW + 22
  const ended = (value: number): string => `${figure(value / range.scale, { signed: true })} ${range.unit}`
  const inner = (
    <g key={keyed ? `${lo}:${hi}` : 'one'} style={{ transitionDelay: paused(delay) }}>
      <path class='pen-grid stroke-1' d={svg.level(tall - 16, left, right)} />
      {([[lo, left, 'start'], [hi, right, 'end']] as const).map(([value, edge, anchor]) => (
        <Swap anchor={anchor} class='fill-quiet font-numerals text-11' delay={delay} svg text={ended(value)}
          x={edge} y={tall - 3} />
      ))}
      <path class={['pen-muted-shown stroke-1 dash-dotted', MOVE, lo < 0 && hi > 0 ? 'opacity-100' : 'opacity-0']}
        d={`M0,0 V${tall - 16}`} style={placed(at(svg.clamp(x(0), left, right), 0), delay)} />
      {next ? windowOf(next, x, tall, delay) : null}
      {rows.map((row, index) => stepOf(row, index, x, range, width, delay))}
    </g>
  )
  const body = keyed
    ? <Transition {...FADED}>{inner}</Transition>
    : inner
  return { body, tall, x }
}

/**
 * Draws one pass's trace as a telescope of three panels on the gauge's fixed
 * scales, each magnifying the window the one above leaves in ink. The first,
 * in meters, runs from the ellipsoid through the frame and the geoid, the
 * second, in centimeters, takes the samples' medians and the land's motion
 * to SWOT's height on NAVD 88, and the third takes the gauge's level away to
 * leave the residual, each panel setting off after the one above it.
 */
export function telescopeOf(one: Traced, trace: found.Trace, width: number): VNode {
  const { heights: [ellipsoid, frame, geoid, navd, swot], residual } = found.standsOf(trace)
  const scales = scalesOf(one)
  const center = (Math.min(geoid, navd, swot) + Math.max(geoid, navd, swot)) / 2
  const window = [center - scales.cms / 2, center + scales.cms / 2] as const
  const meters = lensOf([
    { from: 0,         hue: 'apricot', name: 'Ellipsoid', to: ellipsoid },
    { from: ellipsoid, hue: 'apricot', name: 'Frame',     to: frame     },
    { from: frame,     hue: 'apricot', name: 'Geoid out', to: geoid     }
  ], { scale: 100, span: scales.meters, unit: 'm' }, width, PHASE.lens1, window)
  const cms = lensOf([
    { from: geoid, hue: 'apricot', name: 'Medians', to: navd },
    { from: navd,  hue: 'apricot', name: 'Land',    to: swot }
  ], { scale: 1, span: window, unit: 'cm' }, width, PHASE.lens2, null)
  const last = lensOf([
    { from: 0,    hue: 'apricot', name: 'SWOT',  to: swot     },
    { from: swot, hue: 'celadon', name: 'Gauge', to: residual }
  ], { scale: 1, span: lastOf(swot, residual), unit: 'cm' }, width, PHASE.lens3, null, true)
  const second = meters.tall + GAP
  const third  = second + cms.tall + GAP
  const apex   = (meters.x(window[0]) + meters.x(window[1])) / 2
  const fall   = second - 4 - (meters.tall - 12)
  const skew   = Math.atan2(-apex, fall) / svg.DEGREE
  return (
    <svg aria-label={`From the ellipsoid to a residual of ${found.centimeters(residual, { signed: true })}`}
      class='block h-auto w-full overflow-visible select-none' role='img'
      viewBox={`0 0 ${width} ${third + last.tall}`}>
      {meters.body}
      <path class={['fill-ink opacity-7', MOVE]} d={`M0,0 L6,${svg.fmt(fall)} H${svg.fmt(width - 6)} Z`}
        style={placed(`${at(apex, meters.tall - 12)} skewX(${svg.fmt(skew)}deg)`, PHASE.lens1)} />
      <g transform={`translate(0 ${second})`}>{cms.body}</g>
      <path class='pen-grid stroke-1' d={svg.level(third - GAP / 2, 6, width - 6)} />
      <g transform={`translate(0 ${third})`}>{last.body}</g>
    </svg>
  )
}
