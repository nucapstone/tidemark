import { Card, Reach, WORDS, everyValue, markKey } from '@tidemark/kit/chrome'
import { Menu, type Offering }              from '@tidemark/kit/controls'
import * as svg                             from '@tidemark/kit/drawing'
import { type ComputedRef, type VNode, computed, defineComponent, ref } from 'vue'

import * as found                      from '../../../lib/shared/findings/traces.ts'
import { keyMark }                     from '../../../lib/shared/gauges/map/pins.ts'
import { STATIONS, huedOf, standingOf } from '../../../lib/shared/gauges/map/stations.ts'
import { LOOK, useColumn }             from '../../shared/drawn.tsx'
import { passCard, receipt, strip }    from './offset.tsx'
import { HEADED, PARTS, Scrub, anchorOffsetKey, carding, gridded, hairline, passMark, scaled, screenedKey, sketched, titled } from './parts.tsx'

/**
 * Where a chart's plot sits inside its plate, in pixels from each edge, and
 * how tall each chart stands.
 */
const FRAME = { bottom: 34, left: 52, levels: 280, residuals: 240, right: 14, top: 34 }
/**
 * The room a month's label takes along the time axis, in pixels.
 */
const TICK_ROOM = 64
/**
 * The scale placing an instant across the plot of a plate `width` pixels
 * wide, beside a tick at the start of each quarter year the passes span.
 */
function timed(traces: readonly found.Trace[], width: number): { ticks: number[], x: (time: number | string) => number } {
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
  return { ticks, x: time => x(new Date(time).getTime()) }
}

/**
 * Every how many quarter years the axis names one, so each label stands at
 * least `TICK_ROOM` pixels from the next.
 */
const spacedBy = (ticks: readonly number[], x: (time: number | string) => number): number =>
  ticks.length < 2 ? 1 : Math.ceil(TICK_ROOM / Math.max(1, x(ticks[1]!) - x(ticks[0]!)))

/**
 * The gridlines and their labels down a plot, the axis's unit at its top, and
 * a tick at each quarter year along its foot.
 */
function axes(grid: readonly number[], y: (value: number) => number, ticks: readonly number[], x: (time: number | string) => number, width: number, tall: number): VNode[] {
  return [
    ...gridded(grid, y, FRAME.left, width - FRAME.right),
    <text class={LOOK.label()} x={4} y={FRAME.top - 12}>cm</text>,
    ...ticks.filter((_, index) => index % spacedBy(ticks, x) === 0).map(at => (
      <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(at))} y={tall - 12}>{new Date(at).toISOString().slice(0, 7)}</text>
    ))
  ]
}

/**
 * The scale placing a height on the levels chart, reaching each pass's level
 * and the bar of its height.
 */
const levelScale = (traces: readonly found.Trace[]): ReturnType<typeof scaled> =>
  scaled(traces.flatMap(trace => [trace.level, trace.height - trace.uncertainty, trace.height + trace.uncertainty]), FRAME.top, FRAME.levels - FRAME.bottom)

/**
 * The scale placing a residual on the residuals chart, reaching each pass's
 * bar, zero, and the median anchor offset.
 */
const residualScale = (traces: readonly found.Trace[]): ReturnType<typeof scaled> =>
  scaled([...traces.flatMap(trace => [trace.residual - trace.uncertainty, trace.residual + trace.uncertainty]), 0, found.ANCHOR_OFFSET], FRAME.top, FRAME.residuals - FRAME.bottom)

/**
 * The gauge's level and SWOT's height at each pass on NAVD 88, the level a
 * ring and the height a point with a bar of its own uncertainty in the hue of
 * the way the satellite flew under its title, the pass a reader reaches
 * ringed, and a line down the plot through the pass `pointing` names.
 */
function levels(traces: readonly found.Trace[], width: number, shown: number, pointing: number | null, scrub: Scrub): VNode {
  const { ticks, x } = timed(traces, width)
  const { grid, y }  = levelScale(traces)
  return (
    <svg {...scrub.plot} viewBox={`0 0 ${width} ${FRAME.levels}`}>
      {titled('SWOT’s and Gauge readings', FRAME.left, width - FRAME.right)}
      {axes(grid, y, ticks, x, width, FRAME.levels)}
      {pointing === null ? null : hairline(x(traces[pointing]!.time), FRAME.top, FRAME.levels - FRAME.bottom)}
      {traces.map((trace, index) => {
        const at = x(trace.time)
        return (
          <g data-index={index} data-part='pass'>
            <circle class={PARTS.level()} cx={svg.fmt(at)} cy={svg.fmt(y(trace.level))} data-part='level' r={2} />
            {passMark(trace, trace.height, at, y, { picked: index === shown })}
          </g>
        )
      })}
    </svg>
  )
}

/**
 * SWOT less the gauge at each pass, a point with a bar of the height's own
 * uncertainty in the hue of the way the satellite flew, under a dashed line at
 * the median of each heading's passes and of every pass the screen keeps, the
 * offset, and a dotted line at the median anchor offset, with the correlation
 * of the two across the passes the screen keeps in the corner, under its
 * title, and a line down the plot through the pass `pointing` names.
 */
function residuals(traces: readonly found.Trace[], width: number, shown: number, pointing: number | null, scrub: Scrub): VNode {
  const { ticks, x } = timed(traces, width)
  const { grid, y } = residualScale(traces)
  const across = (value: number): string => svg.level(y(value), FRAME.left, width - FRAME.right)
  const kept = traces.filter(trace => !trace.screened)
  const correlation = found.correlationOf(kept.map(trace => trace.level), kept.map(trace => trace.height))
  const medians = (['north', 'south'] as const).flatMap(heading => {
    const held = traces.filter(trace => found.headingOf(trace) === heading)
    return found.keptOf(held).length > 0 ? [<path class={HEADED[heading].run} d={across(found.offsetOf(held))} />] : []
  })
  return (
    <svg {...scrub.plot} viewBox={`0 0 ${width} ${FRAME.residuals}`}>
      {titled('SWOT - Gauge', FRAME.left, width - FRAME.right)}
      {axes(grid, y, ticks, x, width, FRAME.residuals)}
      {pointing === null ? null : hairline(x(traces[pointing]!.time), FRAME.top, FRAME.residuals - FRAME.bottom)}
      {medians}
      <path class={PARTS.offset()} d={across(found.offsetOf(traces))} data-part='offset' />
      <path class={PARTS.dotted()} d={across(found.ANCHOR_OFFSET)} data-part='anchor-offset' />
      <text class={PARTS.corner()} data-part='correlation' text-anchor='end' x={width - FRAME.right} y={FRAME.top - 12}>
        {Number.isNaN(correlation) ? '' : `r = ${correlation.toFixed(3)}`}
      </text>
      {traces.map((trace, index) => <g data-index={index} data-part='residual'>{passMark(trace, trace.residual, x(trace.time), y, { picked: index === shown })}</g>)}
    </svg>
  )
}

/**
 * The scrubs of the two charts, each reaching the pass nearest the pointer
 * across the plot, wherever it stands up or down, and both holding the one
 * pass `reach` holds, which `card` opens on beside its mark in the chart the
 * pointer stands in.
 */
function scrubbed(traces: ComputedRef<found.Trace[]>, across: ComputedRef<number>, reach: Reach<number>, card: Card<found.Trace>): readonly [Scrub, Scrub] {
  const marks = (scale: typeof levelScale, values: (trace: found.Trace) => readonly number[]) => computed(() => {
    const [{ x }, { y }] = [timed(traces.value, across.value), scale(traces.value)]
    return traces.value.flatMap((trace, index) => values(trace).map(value => [index, [x(trace.time), y(value)]] as const))
  })
  const scrubbing = (scrub: () => Scrub) => ({
    ...carding(reach, card, () => traces.value, scrub),
    across    : true,
    label     : 'The pass the figure traces, nearest the pointer, stepped with the arrow keys',
    valueText : (index: number) => found.passNamed(traces.value[index]!)
  })
  const scrubs: [Scrub, Scrub] = [
    new Scrub(reach.picked, { ...scrubbing(() => scrubs[0]), marks: marks(levelScale, trace => [trace.level, trace.height]) }),
    new Scrub(reach.picked, { ...scrubbing(() => scrubs[1]), marks: marks(residualScale, trace => [trace.residual]) })
  ]
  return scrubs
}

/**
 * The key to the figure's marks, each named once a reader reaches for it.
 */
const keyed = (): VNode => markKey(PARTS.key(), [
  { mark: sketched([<circle class={PARTS.level()} cx={10} cy={10} r={4} />]), name: 'The gauge’s level' },
  { mark: sketched([<circle class={PARTS.north()} cx={10} cy={10} r={4} />]), name: 'SWOT, northbound' },
  { mark: sketched([<circle class={PARTS.south()} cx={10} cy={10} r={4} />]), name: 'SWOT, southbound' },
  screenedKey(),
  { mark: sketched([<path class={PARTS.offset()} d={svg.level(10, 2, 18)} />]), name: 'The offset, the kept passes’ median' },
  anchorOffsetKey()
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
      <tr>{['Pass', 'Product', 'Gauge', 'SWOT', 'SWOT - Gauge', 'Uncertainty', 'Screen'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {traces.map(trace => (
        <tr>
          <td>{found.passNamed(trace)}</td>
          <td>{found.productOf(trace)}</td>
          <td>{found.centimeters(trace.level)}</td>
          <td>{found.centimeters(trace.height)}</td>
          <td>{found.centimeters(trace.residual, { signed: true })}</td>
          <td>{`±${found.centimeters(trace.uncertainty)}`}</td>
          <td>{trace.screened ? 'Set aside' : 'Kept'}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * What the figure of one gauge holds while a reader works it: the column it
 * is laid out across, the gauge, its passes, the pass reached on either
 * chart, the card the pointer opens on it, and each chart's scrub, beside
 * picking a gauge, which reaches its middle pass, and picking a pass by its
 * key.
 */
export function useTracing() {
  const column  = useColumn()
  const station = ref(found.OPENS_AT)
  const traces  = computed(() => found.tracesAt(station.value))
  const reach   = new Reach(ref(found.middleOf(traces.value)))
  const card    = new Card<found.Trace>(svg.PAUSES.station)
  const scrubs  = scrubbed(traces, column.across, reach, card)
  const pickStation = (key: string): void => {
    station.value        = key
    reach.picked.value   = found.middleOf(traces.value)
    reach.pointing.value = null
  }
  const pick = (key: string): void => { reach.picked.value = traces.value.findIndex(trace => found.keyOf(trace) === key) }
  return { card, column, pick, pickStation, reach, scrubs, station, traces }
}

/**
 * The menu picking the gauge `tracing` follows.
 */
export const gaugeMenu = (tracing: ReturnType<typeof useTracing>): VNode =>
  <Menu groups={offered()} label='pick another gauge' onUpdate:picked={tracing.pickStation} picked={tracing.station.value} />

/**
 * The figure of the gauge `tracing` follows under `picker`, beside the key,
 * its two charts and the card a pass opens, the menu of its passes, the pass traced from the ellipsoid
 * as `told` draws it across the column, the strip of every residual, and the
 * table of every pass.
 */
export function traced(
  tracing : ReturnType<typeof useTracing>,
  picker  : VNode,
  told    : (trace: found.Trace, width: number) => VNode = receipt
): VNode {
  const { card, column, pick, reach, scrubs, traces } = tracing
  const [held, width, shown, pointing] = [traces.value, column.across.value, reach.shown.value, reach.pointing.value]
  const passed = held[shown]!
  return (
    <div class={PARTS.base()} ref={column.box}>
      <div class={PARTS.controls()}>
        {picker}
        {keyed()}
      </div>
      <div class={LOOK.chart()}>{levels(held, width, shown, pointing, scrubs[0])}</div>
      <div class={LOOK.chart()}>{residuals(held, width, shown, pointing, scrubs[1])}</div>
      <Menu
        groups={[{ label: 'Passes', options: held.map(trace => ({ hue: '', key: found.keyOf(trace), label: found.passNamed(trace), mark: '' })) }]}
        label='pick another pass'
        onUpdate:picked={pick}
        picked={found.keyOf(passed)}
      />
      {told(passed, width)}
      <div class={LOOK.chart()}>{strip(held, width, found.keyOf(passed))}</div>
      {everyValue(() => table(held))}
      {card.shown(trace => passCard(trace, held, card))}
    </div>
  )
}

/**
 * One gauge pass by pass, picked from a menu, its level and SWOT's height on
 * NAVD 88 at each pass over SWOT less the gauge with the median of each
 * heading's passes, the offset, the median anchor offset, and the
 * correlation, then one pass a reader picks traced from the ellipsoid to its
 * residual, over every residual stacked by value under the offset, with every
 * pass's numbers folded shut as a table.
 */
export const GaugeTraces = defineComponent({
  name  : 'GaugeTraces',
  slots : WORDS,

  setup(_, { slots }) {
    const tracing = useTracing()
    return () => (
      <div>
        {slots.default?.()}
        {traced(tracing, gaugeMenu(tracing))}
      </div>
    )
  }
})
