import { WORDS, everyValue, markKey } from '@tidemark/kit/chrome'
import { Menu, type Offering }       from '@tidemark/kit/controls'
import * as svg                      from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref } from 'vue'

import { keyMark }                     from '../../../lib/shared/gauges/map/pins.ts'
import { STATIONS, huedOf, standingOf } from '../../../lib/shared/gauges/map/stations.ts'
import * as found                      from '../../../lib/shared/findings/traces.ts'
import { LOOK, useColumn }             from '../../shared/drawn.tsx'
import { receipt, strip }              from './offset.tsx'
import { HEADED, PARTS, biased, gridded, scaled, sketched } from './parts.tsx'

/**
 * Where a chart's plot sits inside its plate, in pixels from each edge, and
 * how tall each chart stands.
 */
const FRAME = { bottom: 34, left: 52, levels: 280, residuals: 240, right: 14, top: 34 }
/**
 * The scale placing an instant across the plot of a plate `width` pixels
 * wide, beside a tick at the start of each quarter year the passes span.
 */
function timed(traces: readonly found.Trace[], width: number): { ticks: number[], x: (time: string) => number } {
  const times = traces.map(trace => Date.parse(trace.time))
  const [first, last] = [Math.min(...times), Math.max(...times)]
  const x = (time: number): number =>
    svg.lerp(FRAME.left, width - FRAME.right, last === first ? 0.5 : (time - first) / (last - first))
  const start = new Date(first)
  const ticks: number[] = []
  for (let at = Date.UTC(start.getUTCFullYear(), Math.ceil(start.getUTCMonth() / 3) * 3, 1); at <= last;) {
    ticks.push(at)
    const next = new Date(at)
    at = Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 3, 1)
  }
  return { ticks, x: time => x(Date.parse(time)) }
}

/**
 * The gridlines and their labels down a plot, the axis's unit at its top, and
 * a tick at each quarter year along its foot.
 */
function axes(grid: readonly number[], y: (value: number) => number, ticks: readonly number[], x: (time: number) => number, width: number, tall: number): VNode[] {
  return [
    ...gridded(grid, y, FRAME.left, width - FRAME.right),
    <text class={LOOK.label()} x={4} y={FRAME.top - 12}>cm</text>,
    ...ticks.map(at => (
      <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(at))} y={tall - 12}>{new Date(at).toISOString().slice(0, 7)}</text>
    ))
  ]
}

/**
 * The gauge's level and SWOT's height at each pass on NAVD 88, the level a
 * ring and the height a point with a bar of its own uncertainty in the hue of
 * the way the satellite flew, the pass a reader picked ringed.
 */
function levels(traces: readonly found.Trace[], width: number, picked: string, pick: (key: string) => void): VNode {
  const { ticks, x } = timed(traces, width)
  const { grid, y }  = scaled(traces.flatMap(trace => [trace.level, trace.height - trace.uncertainty, trace.height + trace.uncertainty]), FRAME.top, FRAME.levels - FRAME.bottom)
  return (
    <svg aria-label='The gauge’s level and SWOT’s height on NAVD 88 at each pass' role='img' viewBox={`0 0 ${width} ${FRAME.levels}`}>
      {axes(grid, y, ticks, at => x(new Date(at).toISOString()), width, FRAME.levels)}
      {traces.map(trace => {
        const [at, heading] = [x(trace.time), HEADED[found.headingOf(trace)]]
        return (
          <g data-part='pass' onClick={() => pick(found.keyOf(trace))}>
            <path class={heading.bar} d={svg.plumb(at, y(trace.height - trace.uncertainty), y(trace.height + trace.uncertainty))} />
            <circle class={PARTS.level()} cx={svg.fmt(at)} cy={svg.fmt(y(trace.level))} data-part='level' r={2} />
            <circle class={heading.point} cx={svg.fmt(at)} cy={svg.fmt(y(trace.height))} r={2} />
            {found.keyOf(trace) === picked ? <circle class={PARTS.picked()} cx={svg.fmt(at)} cy={svg.fmt(y(trace.height))} r={5} /> : null}
          </g>
        )
      })}
    </svg>
  )
}

/**
 * SWOT less the gauge at each pass, a point with a bar of the height's own
 * uncertainty in the hue of the way the satellite flew, under a dashed line at
 * the median of each heading's passes and of every pass, the offset, and a
 * dotted line at the SWOT bias the anchors show, with the correlation of the
 * two across the passes in the corner.
 */
function residuals(traces: readonly found.Trace[], width: number, picked: string, pick: (key: string) => void): VNode {
  const { ticks, x } = timed(traces, width)
  const offset = found.median(traces.map(trace => trace.residual))
  const { grid, y } = scaled([
    ...traces.flatMap(trace => [trace.residual - trace.uncertainty, trace.residual + trace.uncertainty]), 0, found.BIAS
  ], FRAME.top, FRAME.residuals - FRAME.bottom)
  const correlation = found.correlationOf(traces.map(trace => trace.level), traces.map(trace => trace.height))
  const medians = (['north', 'south'] as const).flatMap(heading => {
    const held = traces.filter(trace => found.headingOf(trace) === heading)
    return held.length > 0 ? [<path class={HEADED[heading].run} d={svg.level(y(found.median(held.map(trace => trace.residual))), FRAME.left, width - FRAME.right)} />] : []
  })
  return (
    <svg aria-label='SWOT less the gauge at each pass' role='img' viewBox={`0 0 ${width} ${FRAME.residuals}`}>
      {axes(grid, y, ticks, at => x(new Date(at).toISOString()), width, FRAME.residuals)}
      {medians}
      <path class={PARTS.offset()} d={svg.level(y(offset), FRAME.left, width - FRAME.right)} data-part='offset' />
      <path class={PARTS.bias()} d={svg.level(y(found.BIAS), FRAME.left, width - FRAME.right)} data-part='bias' />
      <text class={PARTS.corner()} data-part='correlation' text-anchor='end' x={width - FRAME.right} y={FRAME.top - 12}>
        {Number.isNaN(correlation) ? '' : `r = ${correlation.toFixed(3)}`}
      </text>
      {traces.map(trace => {
        const [at, heading] = [x(trace.time), HEADED[found.headingOf(trace)]]
        return (
          <g data-part='residual' onClick={() => pick(found.keyOf(trace))}>
            <path class={heading.bar} d={svg.plumb(at, y(trace.residual - trace.uncertainty), y(trace.residual + trace.uncertainty))} />
            <circle class={heading.point} cx={svg.fmt(at)} cy={svg.fmt(y(trace.residual))} r={2} />
            {found.keyOf(trace) === picked ? <circle class={PARTS.picked()} cx={svg.fmt(at)} cy={svg.fmt(y(trace.residual))} r={5} /> : null}
          </g>
        )
      })}
    </svg>
  )
}

/**
 * The key to the figure's marks, each named once a reader reaches for it.
 */
const keyed = (): VNode => markKey(PARTS.key(), [
  { mark: sketched([<circle class={PARTS.level()} cx={10} cy={10} r={4} />]), name: 'The gauge’s level' },
  { mark: sketched([<circle class={PARTS.north()} cx={10} cy={10} r={4} />]), name: 'SWOT, northbound' },
  { mark: sketched([<circle class={PARTS.south()} cx={10} cy={10} r={4} />]), name: 'SWOT, southbound' },
  { mark: sketched([<path class={PARTS.offset()} d={svg.level(10, 2, 18)} />]), name: 'The offset, every pass’s median' },
  biased()
])

/**
 * The gauges the menu offers, the anchors apart from the targets, each named
 * by its place.
 */
const offered = (): Offering[] => ([['Anchors', true], ['Targets', false]] as const).map(([label, anchor]) => ({
  label,
  options: found.STATIONS_TRACED
    .map(station => STATIONS.find(each => each.station === station)!)
    .filter(station => station.anchor === anchor)
    .map(station => ({
      hue   : huedOf(standingOf(station))['--tm-hue'],
      key   : station.station,
      label : found.namedOf(station.station),
      mark  : keyMark(standingOf(station))
    }))
}))

/**
 * Every pass at the gauge as a table, in the order the figure draws them.
 */
const table = (traces: readonly found.Trace[]): VNode[] => [
  <table>
    <thead>
      <tr>{['Pass', 'Product', 'Gauge', 'SWOT', 'SWOT less gauge', 'Uncertainty'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {traces.map(trace => (
        <tr>
          <td>{found.passNamed(trace)}</td>
          <td>{found.productOf(trace)}</td>
          <td>{`${trace.level.toFixed(1)} cm`}</td>
          <td>{`${trace.height.toFixed(1)} cm`}</td>
          <td>{found.signed(trace.residual)}</td>
          <td>{`±${trace.uncertainty.toFixed(1)} cm`}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * One gauge pass by pass, picked from a menu, its level and SWOT's height on
 * NAVD 88 at each pass over SWOT less the gauge with the median of each
 * heading's passes, the offset, the SWOT bias the anchors show, and the
 * correlation, then one pass a reader picks traced from the ellipsoid to its
 * residual, over every residual stacked by value under the offset, with every
 * pass's numbers folded shut as a table.
 */
export const GaugeTraces = defineComponent({
  name  : 'GaugeTraces',
  slots : WORDS,

  setup(_, { slots }) {
    const column  = useColumn()
    const station = ref(found.OPENS_AT)
    const chosen  = ref('')
    const traces  = computed(() => found.tracesAt(station.value))
    const picked  = computed(() => {
      const held   = traces.value
      const middle = found.median(held.map(trace => trace.residual))
      return held.find(trace => found.keyOf(trace) === chosen.value)
        ?? held.reduce((best, trace) => Math.abs(trace.residual - middle) < Math.abs(best.residual - middle) ? trace : best)
    })
    const pickStation = (key: string): void => { station.value = key; chosen.value = '' }
    const pick        = (key: string): void => { chosen.value = key }
    return () => {
      const [held, width, at] = [traces.value, column.across.value, found.keyOf(picked.value)]
      return (
        <div>
          {slots.default?.()}
          <div class={PARTS.base()}>
            <div class={PARTS.controls()}>
              <Menu groups={offered()} label='pick another gauge' onUpdate:picked={pickStation} picked={station.value} />
              {keyed()}
            </div>
            <div class={LOOK.chart()} ref={column.box}>{levels(held, width, at, pick)}</div>
            <div class={LOOK.chart()}>{residuals(held, width, at, pick)}</div>
            <Menu
              groups={[{ label: 'Passes', options: held.map(trace => ({ hue: '', key: found.keyOf(trace), label: found.passNamed(trace), mark: '' })) }]}
              label='pick another pass'
              onUpdate:picked={pick}
              picked={at}
            />
            {receipt(picked.value)}
            <div class={LOOK.chart()}>{strip(held, width, at)}</div>
            {everyValue(() => table(held))}
          </div>
        </div>
      )
    }
  }
})
