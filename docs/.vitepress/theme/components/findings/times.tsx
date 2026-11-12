import type { Card }     from '@tidemark/kit/chrome'
import * as svg          from '@tidemark/kit/drawing'
import { extent, ticks } from 'd3-array'
import type { VNode }    from 'vue'

import { centimeters, figure } from '../../../lib/shared/common/lengths.ts'
import type { Traced }         from '../../../lib/shared/findings/gauges.ts'
import * as found              from '../../../lib/shared/findings/traces.ts'
import * as figured            from './figure.tsx'
import * as marks              from './marks.tsx'

/**
 * Lays out a chart over time `tall` pixels high across `width`, placing each
 * pass's instant along it and a value up it, beside its gridlines and the
 * first day of each year the passes reach.
 */
function timeFrame(one: Traced, width: number, tall: number, values: readonly number[]) {
  const [left, right, top, bottom] = [40, width - 10, 22, tall - 22]
  const times    = one.passes.map(trace => Date.parse(trace.time))
  const [first, last] = extent(times) as [number, number]
  const along    = figured.alongTime(first, last, left, right)
  const x        = (time: number | string): number => along(new Date(time).getTime())
  const [low, high] = extent(values) as [number, number]
  const pad      = (high - low) / 10 || 5
  const [lo, hi] = [low - pad, high + pad]
  const y        = (value: number): number => svg.lerp(bottom, top, (value - lo) / (hi - lo))
  const [from, to] = [new Date(first).getUTCFullYear() + 1, new Date(last).getUTCFullYear()]
  const years    = Array.from(
    { length: Math.max(0, to - from + 1) },
    (_, index) => Date.UTC(from + index, 0, 1)
  )
  return { bottom, grid: ticks(lo, hi, 4), left, right, top, x, y, years }
}

type Frame = ReturnType<typeof timeFrame>

/**
 * Draws a time chart's gridlines, each value at the plot's start, and each
 * year's first day along its foot.
 */
const axesOf = ({ bottom, grid, left, right, top, x, y, years }: Frame, tall: number): VNode[] => [
  ...grid.map(value => (
    <g>
      <path class='pen-grid stroke-1' d={svg.level(y(value), left, right)} />
      <text class='fill-quiet font-numerals text-11' text-anchor='end' x={left - 6} y={svg.fmt(y(value) + 4)}>
        {figure(value, { places: 0, signed: true })}
      </text>
    </g>
  )),
  ...years.map(day => (
    <g>
      <path class='pen-grid stroke-1' d={svg.plumb(x(day), top, bottom + 4)} />
      <text class='fill-quiet font-numerals text-11' x={svg.fmt(x(day) + 4)} y={tall - 6}>
        {new Date(day).getUTCFullYear()}
      </text>
    </g>
  ))
]

/**
 * Opens `card` on `trace` beside its mark while the pointer rests on it,
 * closing it a beat after the pointer leaves.
 */
const carded = (card: Card<found.Trace>, trace: found.Trace, mark: VNode): VNode => (
  <g onPointerenter={(event: PointerEvent) => { card.open(trace, event.currentTarget as SVGElement) }}
    onPointerleave={card.release}>
    {mark}
  </g>
)

/**
 * Draws a hairline down a time chart at the pass picked, dashed in the ink,
 * and at the pass a pointer rests on while `card` holds it, solid in the
 * quiet ink.
 */
const rulesOf = (frame: Frame, picked: found.Trace | undefined, card: Card<found.Trace>): VNode[] =>
  ([['picked', picked, 'pen-ink dash-guide'], ['reached', card.held.value, 'pen-quiet']] as const)
    .flatMap(([part, trace, look]) => trace
      ? [
        <g class={figured.MOVE} data-part={part} style={{ transform: figured.at(frame.x(trace.time), 0) }}>
          <path class={[look, 'stroke-1']} d={svg.plumb(0, frame.top, frame.bottom)} />
        </g>
      ]
      : [])

/**
 * Draws the gauge's level and SWOT's height at each pass on NAVD 88 over
 * time, the level a ring and the height a dot in its group's hue.
 */
export function levelsChart(
  { card, family, grouping, keeps, one, picked } : marks.Charting,
  width                                          : number
): VNode {
  const tall  = 170
  const frame = timeFrame(one, width, tall, one.passes.flatMap(trace => [trace.level, trace.height]))
  return (
    <svg aria-label={`The gauge’s level and SWOT’s height at each pass at ${one.name}`}
      class='block h-auto w-full select-none' role='group' viewBox={`0 0 ${width} ${tall}`}>
      {axesOf(frame, tall)}
      {rulesOf(frame, picked, card)}
      {one.passes.map((trace, index) => carded(card, trace, marks.markOf(
        family.pass,
        trace,
        keeps[index]!,
        [frame.x(trace.time), frame.y(trace.level)],
        'ring',
        2.2
      )))}
      {one.passes.map((trace, index) => carded(card, trace, marks.markOf(
        family.pass,
        trace,
        keeps[index]!,
        [frame.x(trace.time), frame.y(trace.height)],
        grouping.hues[grouping.at[index]!]!
      )))}
      <text class='caps fill-quiet' x={frame.left} y={frame.top - 4}>○ Gauge · ● SWOT</text>
    </svg>
  )
}

/**
 * Sets labels down a chart's end at the heights they name, pushed apart
 * until none sits nearer than `gap` pixels to the next.
 */
function apart(wanted: readonly number[], gap = 14): number[] {
  const placed = Array.from<number>({ length: wanted.length })
  let last     = -Infinity
  for (const [want, at] of wanted.map((y, index) => [y, index] as const).toSorted((a, b) => a[0] - b[0])) {
    last       = Math.max(want, last + gap)
    placed[at] = last
  }
  return placed
}

/**
 * Draws SWOT less the gauge at each pass over time, a dot in its group's hue,
 * the gauge's zero a line, and the median of each group's kept passes a
 * dashed line in its hue, across the year it spans where the passes group by
 * year, each named at the chart's end.
 */
export function residualsChart(
  { card, family, grouping, keeps, one, picked, reach } : marks.Charting,
  width                                                 : number
): VNode {
  const tall   = 150
  const frame  = timeFrame(one, width - 46, tall, [one.usual - reach, one.usual + reach, 0])
  const groups = grouping.names.flatMap((name, group) => {
    const passes = one.passes.filter((_, index) => grouping.at[index] === group && keeps[index])
    return found.keptOf(passes).length > 0
      ? [{ hue: grouping.medians[group]!, name, passes, value: found.offsetOf(passes) }]
      : []
  })
  const ys     = apart([frame.y(0) + 4, ...groups.map(group => frame.y(group.value) + 4)])
  return (
    <svg aria-label={`SWOT less the gauge at each pass at ${one.name}`}
      class='block h-auto w-full select-none' role='group' viewBox={`0 0 ${width} ${tall}`}>
      {axesOf(frame, tall)}
      <path class='pen-celadon-shown stroke-2' d={svg.level(frame.y(0), frame.left, frame.right)} />
      {rulesOf(frame, picked, card)}
      {one.passes.map((trace, index) => carded(card, trace, marks.markOf(
        family.pass,
        trace,
        keeps[index]!,
        [frame.x(trace.time), frame.y(svg.clamp(trace.residual, one.usual - reach, one.usual + reach))],
        grouping.hues[grouping.at[index]!]!
      )))}
      <text class={['caps fill-celadon-text', figured.MOVE]} style={{ transform: figured.at(0, ys[0]!) }}
        x={frame.right + 4}>
        Gauge
      </text>
      {groups.map((group, index) => {
        const [from, to] = grouping.key === 'year'
          ? [frame.x(group.passes[0]!.time), frame.x(group.passes.at(-1)!.time)]
          : [frame.left, frame.right]
        return (
          <g>
            <g class={figured.MOVE} style={{ transform: figured.at(0, frame.y(group.value)) }}>
              <path class={[marks.HUES[group.hue].line, 'stroke-2 dash-guide']}
                d={svg.level(0, from, Math.max(from + 6, to))} />
            </g>
            <text class={['caps tabular-nums', marks.HUES[group.hue].label, figured.MOVE]}
              style={{ transform: figured.at(0, ys[index + 1]!) }} x={frame.right + 4}>
              {figure(group.value, { signed: true })}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/**
 * Sets the card a pass on either time chart opens, naming the pass over
 * SWOT's height with its uncertainty and the gauge's level on NAVD 88, SWOT
 * less the gauge, the median of the pass's group where the passes group by
 * year or by way, the gauge's offset, and the median anchor offset, each
 * the charts draw after the spot they draw it with.
 */
export function passCard(trace: found.Trace, { card, grouping, one }: marks.Charting): VNode {
  const group   = grouping.at[one.passes.indexOf(trace)]!
  const spot    = marks.HUES[grouping.hues[group]!].spot
  const peers   = one.passes.filter((_, index) => grouping.at[index] === group)
  const grouped = grouping.key === 'none'
    ? []
    : [{
      name  : `Median, ${grouping.names[group]!}`,
      spot  : marks.HUES[grouping.medians[group]!].spot,
      value : centimeters(found.offsetOf(peers), { signed: true })
    }]
  return figured.factsCard(found.passNamed(trace), [
    { name: 'SWOT', spot, value: `${centimeters(trace.height)} ±${centimeters(trace.uncertainty)}` },
    { name: 'Gauge', spot: 'border-1.5 border-quiet', value: centimeters(trace.level) },
    { name: 'SWOT - Gauge', spot, value: centimeters(trace.residual, { signed: true }) },
    ...grouped,
    { name: 'Gauge’s offset', value: centimeters(one.usual, { signed: true }) },
    figured.ANCHORED
  ], card)
}
