import * as svg from '@tidemark/kit/drawing'
import { type Ref, type VNode, defineComponent, ref } from 'vue'

import { figure }                                 from '../../../lib/shared/common/lengths.ts'
import { keyOf }                                  from '../../../lib/shared/findings/traces.ts'
import { AXES, type Crossed, HOURLY, HOURLY_CROSSED, HOURLY_SIDE, HOURS, type Side } from '../../../lib/shared/neighbors/neighbors.ts'
import { LOOK }                                   from '../../shared/drawn.tsx'
import { GLIDE, type Figure, cardOf, figureOf, footOf, litAt, pressOf, useFigure } from '../../shared/cards.tsx'
import { PASS, PICKING, STATION, pick }           from '../../shared/picks.ts'
import { cm, correlationOf, paintOf, readoutOf, swatched } from './parts.tsx'

/**
 * The ticks of an axis spanning `span`, every whole 200 cm inside it.
 */
const ticksOf = ([low, high]: readonly [number, number]): number[] => svg.range(Math.ceil(low / 200) * 200, Math.floor(high / 200) * 200, 200)

/**
 * A tick's figure, signed, to the whole centimeter.
 */
const tickOf = (tick: number): string => figure(tick, { places: 0, signed: true })

/**
 * The gauge's name and its span of hours over the hourly correlation of its
 * level with its neighbor's, beside it where the figure lays out wide.
 */
const headOf = (side: Side, hours: number, narrow: boolean): VNode => (
  <div class={['grid gap-12', narrow ? '' : 'grid-cols-2 items-start']}>
    <div class='grid content-start gap-6 pt-6'>
      <span class='caps text-ink'>{swatched(side.station, side.label)}</span>
      <span class='caps text-quiet'>{`${hours.toLocaleString('en-US')} hours from ${side.start}`}</span>
    </div>
    {readoutOf(correlationOf(side), 'Hourly correlation with the harbor', !narrow)}
  </div>
)

/**
 * Every pass the figure marks as a table, its instant, the harbor's level
 * over its hour, the gauge's level and SWOT's height at it, and the residual.
 */
const passesTable = (crossed: readonly Crossed[]): VNode[] => [
  <table>
    <thead>
      <tr>{['Pass', 'Harbor', 'Gauge', 'SWOT', 'Residual'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {crossed.map(({ harbor, trace }) => (
        <tr>
          <td>{trace.time}</td>
          <td>{cm(harbor)}</td>
          <td>{cm(trace.level)}</td>
          <td>{cm(trace.height)}</td>
          <td>{cm(trace.residual)}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * Each pass of `crossed` as a mark a press shows alone and picks for every
 * figure with the brook's gauge, its line from the brook's level to SWOT's
 * height at the harbor's level across, set by `x` and `y`, and the band a
 * press lands in, reaching halfway to the pass beside it on either side and
 * never past 9 pixels.
 */
function passesOf(on: Ref<number | null>, paint: string, x: (value: number) => number, y: (value: number) => number, crossed: readonly Crossed[]): VNode[] {
  const spans = svg.reaches(crossed.map(({ harbor }) => x(harbor)), 9)
  return crossed.map(({ harbor, trace }, at) => {
    const [before, after] = spans[at]!
    const [from, to]      = [x(harbor) - before, x(harbor) + after]
    const [top, bottom]   = [Math.min(y(trace.height), y(trace.level)) - 10, Math.max(y(trace.height), y(trace.level)) + 10]
    return (
      <g class={[PICKING, GLIDE, litAt(on, at) ? 'opacity-100' : 'opacity-35']} data-part='pass' data-pass={keyOf(trace)}
        {...pressOf(on, at, `Pass of ${trace.time.slice(0, 10)}`, event => { pick(STATION, HOURLY, event); pick(PASS, keyOf(trace), event) })}>
        <path class='fill-transparent' d={svg.polygon([[from, top], [to, top], [to, bottom], [from, bottom]])} data-part='hit' />
        <g class='pointer-events-none'>
          <path class='stroke-ink stroke-1' d={svg.plumb(x(harbor), y(trace.height), y(trace.level))} />
          <circle class={['stroke-ink stroke-1.5', paint]} cx={svg.fmt(x(harbor))} cy={svg.fmt(y(trace.level))} r={4} />
          <circle class='fill-apricot-shown stroke-raised stroke-1.5' cx={svg.fmt(x(harbor))} cy={svg.fmt(y(trace.height))} r={5} />
        </g>
      </g>
    )
  })
}

/**
 * The brook's level hour by hour against the harbor's, a scatter whose points
 * would lie on the diagonal were the two the same water, with SWOT's height
 * and the brook's level at each pass the screen keeps joined by a line, a
 * press on a pass naming the hour and the two heights and picking the pass
 * and the brook's gauge for every figure.
 */
export const BrookAgainstHarbor = defineComponent({
  name: 'BrookAgainstHarbor',
  setup() {
    const figured = useFigure()
    const on      = ref<number | null>(null)
    return () => brookOf(figured, on, HOURLY_CROSSED)
  }
})

/**
 * The figure at its current width.
 */
function brookOf(figured: Figure, on: Ref<number | null>, crossed: readonly Crossed[]): VNode {
  const side   = HOURLY_SIDE
  const hours  = HOURS[HOURLY]!
  const paint  = paintOf(HOURLY).fill
  const w      = figured.width()
  const narrow = figured.narrow.value
  const h      = Math.round(w * (narrow ? 1.05 : 0.62))
  const left   = 44
  const x      = (value: number): number => svg.lerp(left, w - 6, (value - AXES.across[0]) / (AXES.across[1] - AXES.across[0]))
  const y      = (value: number): number => svg.lerp(h - 22, 8, (value - AXES.up[0]) / (AXES.up[1] - AXES.up[0]))
  const shown  = on.value === null ? null : crossed[on.value] ?? null
  const slope  = Math.atan2(y(AXES.across[1]) - y(AXES.across[0]), x(AXES.across[1]) - x(AXES.across[0])) / svg.DEGREE
  return figureOf(figured, 'brook', [
    headOf(side, hours.length, narrow),
    cardOf(narrow ? 'Against the harbor' : 'Level at the gauge against the harbor', 'cm, NAVD 88', (
      <svg aria-label={`${side.label} against ${side.neighbor_label}, hourly, and SWOT at each pass`} class='block h-auto w-full' role='group' viewBox={`0 0 ${w} ${h}`}>
        {ticksOf(AXES.up).map(tick => (
          <g>
            <path class='stroke-rule stroke-1' d={svg.level(y(tick), left, w)} />
            <text class={LOOK.label()} text-anchor='end' x={left - 6} y={svg.fmt(y(tick) + 4)}>{tickOf(tick)}</text>
          </g>
        ))}
        {ticksOf(AXES.across).map(tick => <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(tick))} y={h - 4}>{tickOf(tick)}</text>)}
        <path class='fill-none stroke-quiet stroke-1 dash-guide' d={svg.trail(AXES.across.map(level => [x(level), y(level)] as const))} />
        {!narrow && <text class={LOOK.label()} transform={`translate(${svg.fmt(x(AXES.across[0] + 15))} ${svg.fmt(y(AXES.across[0] + 15) - 6)}) rotate(${svg.fmt(slope)})`}>the harbor's level</text>}
        <g class={paint} data-part='hours' fill-opacity='0.35'>
          {hours.map(hour => <circle cx={svg.fmt(x(hour.neighbor))} cy={svg.fmt(y(hour.level))} r={1.8} />)}
        </g>
        {!narrow && <text class={LOOK.label()} x={left + 4} y={svg.fmt(y(Math.min(...hours.map(hour => hour.level)) - 65))}>the brook, each hour</text>}
        {passesOf(on, paint, x, y, crossed)}
      </svg>
    ), footOf(
      shown === null ? 'Press a pass' : `${shown.trace.time.slice(0, 10)} · ${narrow ? 'SWOT less gauge' : `SWOT ${cm(shown.trace.height)} · brook ${cm(shown.trace.level)}`}`,
      shown === null ? `${crossed.length} passes` : cm(shown.trace.residual)
    )),
    <p class='m-0 caps text-quiet'>{`Across: ${side.neighbor_label} · Up: ${side.label}, and SWOT at each pass`}</p>
  ], () => passesTable(crossed))
}
