import * as svg from '@tidemark/kit/drawing'
import { type Ref, type VNode, defineComponent, ref } from 'vue'

import { figure }                                 from '../../../lib/shared/common/lengths.ts'
import { type Crossed, HOURLY, HOURLY_SIDE, HOURS, type Side, crossedAt } from '../../../lib/shared/neighbors/neighbors.ts'
import { LOOK }                                   from '../../shared/drawn.tsx'
import { GLIDE, type Figure, cardOf, cm, correlationOf, figureOf, footOf, litAt, paintOf, pressOf, readoutOf, swatched, useFigure } from './parts.tsx'

/**
 * Every pass the figure marks, beside the harbor's level over its hour.
 */
const CROSSED: readonly Crossed[] = crossedAt(HOURLY)

/**
 * The span of `values`, rounded out to whole steps of 250 cm.
 */
const spanOf = (values: readonly number[]): readonly [number, number] =>
  [Math.floor(Math.min(...values) / 250) * 250, Math.ceil(Math.max(...values) / 250) * 250]

/**
 * The lowest and the highest level each axis reaches, in centimeters on
 * NAVD 88. The axis across holds every hour of the harbor, and the axis up
 * holds every hour of the brook, SWOT's height at every pass, and the
 * diagonal.
 */
const ACROSS = spanOf(HOURS[HOURLY]!.map(hour => hour.neighbor))
const UP     = spanOf([...ACROSS, ...HOURS[HOURLY]!.map(hour => hour.level), ...CROSSED.map(({ trace }) => trace.height)])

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
 * The brook's level hour by hour against the harbor's, a scatter whose points
 * would lie on the diagonal were the two the same water, with SWOT's height
 * and the brook's level at each pass the screen keeps joined by a line, a
 * press on a pass naming the hour and the two heights.
 */
export const BrookAgainstHarbor = defineComponent({
  name: 'BrookAgainstHarbor',
  setup() {
    const figured = useFigure()
    const on      = ref<number | null>(null)
    return () => brookOf(figured, on, CROSSED)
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
  const x      = (value: number): number => svg.lerp(left, w - 6, (value - ACROSS[0]) / (ACROSS[1] - ACROSS[0]))
  const y      = (value: number): number => svg.lerp(h - 22, 8, (value - UP[0]) / (UP[1] - UP[0]))
  const shown  = on.value === null ? null : crossed[on.value] ?? null
  const slope  = Math.atan2(y(ACROSS[1]) - y(ACROSS[0]), x(ACROSS[1]) - x(ACROSS[0])) / svg.DEGREE
  const pass   = ({ harbor, trace }: Crossed, at: number): VNode => (
    <g class={['cursor-pointer outline-none', GLIDE, litAt(on, at) ? 'opacity-100' : 'opacity-35']} data-part='pass' {...pressOf(on, at, `Pass of ${trace.time.slice(0, 10)}`)}>
      <path class='stroke-ink stroke-1' d={svg.plumb(x(harbor), y(trace.height), y(trace.level))} />
      <circle class={['stroke-ink stroke-1.5', paint]} cx={svg.fmt(x(harbor))} cy={svg.fmt(y(trace.level))} r={4} />
      <circle class='fill-apricot-shown stroke-raised stroke-1.5' cx={svg.fmt(x(harbor))} cy={svg.fmt(y(trace.height))} r={5} />
      <rect class='fill-transparent' height={svg.fmt(Math.abs(y(trace.height) - y(trace.level)) + 20)} width={18} x={svg.fmt(x(harbor) - 9)} y={svg.fmt(Math.min(y(trace.height), y(trace.level)) - 10)} />
    </g>
  )
  return figureOf(figured, 'brook', [
    headOf(side, hours.length, narrow),
    cardOf(narrow ? 'Against the harbor' : 'Level at the gauge against the harbor', 'cm, NAVD 88', (
      <svg aria-label={`${side.label} against ${side.neighbor_label}, hourly, and SWOT at each pass`} class='block h-auto w-full' role='group' viewBox={`0 0 ${w} ${h}`}>
        {ticksOf(UP).map(tick => (
          <g>
            <path class='stroke-rule stroke-1' d={svg.level(y(tick), left, w)} />
            <text class={LOOK.label()} text-anchor='end' x={left - 6} y={svg.fmt(y(tick) + 4)}>{tickOf(tick)}</text>
          </g>
        ))}
        {ticksOf(ACROSS).map(tick => <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(tick))} y={h - 4}>{tickOf(tick)}</text>)}
        <path class='fill-none stroke-quiet stroke-1 dash-guide' d={svg.trail(ACROSS.map(level => [x(level), y(level)] as const))} />
        {!narrow && <text class={LOOK.label()} transform={`translate(${svg.fmt(x(ACROSS[0] + 15))} ${svg.fmt(y(ACROSS[0] + 15) - 6)}) rotate(${svg.fmt(slope)})`}>the harbor's level</text>}
        <g class={paint} data-part='hours' fill-opacity='0.35'>
          {hours.map(hour => <circle cx={svg.fmt(x(hour.neighbor))} cy={svg.fmt(y(hour.level))} r={1.8} />)}
        </g>
        {!narrow && <text class={LOOK.label()} x={left + 4} y={svg.fmt(y(Math.min(...hours.map(hour => hour.level)) - 65))}>the brook, each hour</text>}
        {crossed.map(pass)}
      </svg>
    ), footOf(
      shown === null ? 'Press a pass' : `${shown.trace.time.slice(0, 10)} · ${narrow ? 'SWOT less gauge' : `SWOT ${cm(shown.trace.height)} · brook ${cm(shown.trace.level)}`}`,
      shown === null ? `${crossed.length} passes` : cm(shown.trace.residual)
    )),
    <p class='m-0 caps text-quiet'>{`Across: ${side.neighbor_label} · Up: ${side.label}, and SWOT at each pass`}</p>
  ], () => passesTable(crossed))
}
