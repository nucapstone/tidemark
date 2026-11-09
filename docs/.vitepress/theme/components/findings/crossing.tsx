import { WORDS, everyValue, markKey } from '@tidemark/kit/chrome'
import { Menu, type Offering }       from '@tidemark/kit/controls'
import * as svg                      from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref } from 'vue'

import { GAUGES }          from '../../../lib/shared/residuals/residuals.ts'
import * as found          from '../../../lib/shared/findings/traces.ts'
import { LOOK, useColumn } from '../../shared/drawn.tsx'
import { HEADED, PARTS, biased, gridded, scaled, sketched } from './parts.tsx'

/**
 * Where the plot sits inside the plate, in pixels from each edge, the plate's
 * height, and how far below the plot the gauges' names start.
 */
const FRAME = { bottom: 120, left: 52, right: 14, tall: 340, top: 34 }
/**
 * The gauges the comparison holds as anchors, which the figure draws as
 * squares.
 */
const ANCHORS = new Set(GAUGES.filter(each => each.anchor).map(each => each.station))

/**
 * The words naming a crossing in the menu, its day, its cycle and pass, the
 * way the satellite flew, and how many gauges it crossed.
 */
const crossingNamed = (crossing: found.Crossing): string =>
  `${crossing.time.slice(0, 10)}, cycle ${crossing.cycle}, pass ${crossing.pass}, ${crossing.heading}bound, `
  + `${crossing.traces.length} ${crossing.traces.length === 1 ? 'gauge' : 'gauges'}`

/**
 * One gauge on the crossing, a point with a bar of the height's own
 * uncertainty, a square at an anchor, drawn hollow at the plot's edge with its
 * value where its residual falls past `found.LIMIT` either side.
 */
function marked(trace: found.Trace, at: number, y: (value: number) => number, edge: [number, number]): VNode[] {
  const heading = HEADED[found.headingOf(trace)]
  const past    = Math.abs(trace.residual) > found.LIMIT
  const middle  = y(found.clipped(trace.residual))
  const point   = ANCHORS.has(trace.station)
    ? <rect class={past ? PARTS.level() : heading.point} height={5} width={5} x={svg.fmt(at - 2.5)} y={svg.fmt(middle - 2.5)} />
    : <circle class={past ? PARTS.level() : heading.point} cx={svg.fmt(at)} cy={svg.fmt(middle)} r={2.5} />
  return [
    past
      ? <text class={LOOK.label()} data-part='past' text-anchor='middle' x={svg.fmt(at)} y={trace.residual > 0 ? edge[0] - 6 : edge[1] + 14}>
          {`${(trace.residual / 100).toFixed(1)} m`}
        </text>
      : <path class={heading.bar} d={svg.plumb(at, y(found.clipped(trace.residual - trace.uncertainty)), y(found.clipped(trace.residual + trace.uncertainty)))} />,
    point
  ]
}

/**
 * SWOT less the gauge on NAVD 88 at every gauge one pass crossed, from south
 * to north, under a dashed line at their median and a dotted one at the SWOT
 * bias the anchors show, each gauge named beneath its mark.
 */
function plate(crossing: found.Crossing, width: number): VNode {
  const traces  = crossing.traces
  const reached = traces.flatMap(trace => [trace.residual - trace.uncertainty, trace.residual + trace.uncertainty])
    .map(found.clipped)
  const bottom  = FRAME.tall - FRAME.bottom
  const { grid, y } = scaled([...reached, 0, found.BIAS], FRAME.top, bottom)
  const x       = (index: number): number =>
    svg.lerp(FRAME.left + 20, width - FRAME.right - 20, traces.length === 1 ? 0.5 : index / (traces.length - 1))
  const middle  = found.median(traces.map(trace => trace.residual))
  return (
    <svg aria-label='SWOT less the gauge on NAVD 88 at every gauge one pass crossed' role='img' viewBox={`0 0 ${width} ${FRAME.tall}`}>
      {gridded(grid, y, FRAME.left, width - FRAME.right)}
      <text class={LOOK.label()} x={4} y={FRAME.top - 12}>cm</text>
      <path class={HEADED[crossing.heading].run} d={svg.level(y(found.clipped(middle)), FRAME.left, width - FRAME.right)} />
      <path class={PARTS.bias()} d={svg.level(y(found.BIAS), FRAME.left, width - FRAME.right)} />
      {traces.flatMap((trace, index) => [
        <g data-part='gauge'>{marked(trace, x(index), y, [FRAME.top, bottom])}</g>,
        <text
          class={LOOK.label()}
          text-anchor='end'
          transform={`rotate(-40 ${svg.fmt(x(index))} ${bottom + 14})`}
          x={svg.fmt(x(index))}
          y={bottom + 14}
        >
          {found.namedOf(trace.station)}
        </text>
      ])}
    </svg>
  )
}

/**
 * The key to the figure's marks, each named once a reader reaches for it.
 */
const keyed = (crossing: found.Crossing): VNode => markKey(PARTS.key(), [
  { mark: sketched([<circle class={HEADED[crossing.heading].point} cx={10} cy={10} r={4} />]), name: 'A network gauge' },
  { mark: sketched([<rect class={HEADED[crossing.heading].point} height={8} width={8} x={6} y={6} />]), name: 'An agency anchor' },
  { mark: sketched([<circle class={PARTS.level()} cx={10} cy={10} r={4} />]), name: `More than ${found.LIMIT / 100} m off` },
  { mark: sketched([<path class={HEADED[crossing.heading].run} d={svg.level(10, 2, 18)} />]), name: 'The median across the gauges' },
  biased()
])

/**
 * The crossings the menu offers, gathered under the year each fell in.
 */
const offered = (): Offering[] => [...Map.groupBy(found.CROSSINGS, crossing => crossing.time.slice(0, 4))]
  .map(([year, crossings]) => ({
    label   : year,
    options : crossings.map(crossing => ({ hue: '', key: crossing.key, label: crossingNamed(crossing), mark: '' }))
  }))

/**
 * Every gauge on the crossing as a table, from south to north.
 */
const table = (crossing: found.Crossing): VNode[] => [
  <table>
    <thead>
      <tr>{['Gauge', 'Kind', 'SWOT less gauge', 'Uncertainty'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {crossing.traces.map(trace => (
        <tr>
          <td>{found.namedOf(trace.station)}</td>
          <td>{ANCHORS.has(trace.station) ? 'Anchor' : 'Target'}</td>
          <td>{found.signed(trace.residual)}</td>
          <td>{`±${trace.uncertainty.toFixed(1)} cm`}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * One pass at a time, picked from a menu, with SWOT less the gauge on NAVD 88
 * at every gauge it crossed from south to north, the anchors as squares and a
 * gauge more than a meter off drawn hollow at the plot's edge with its value,
 * over every gauge's numbers folded shut as a table.
 */
export const PassAcross = defineComponent({
  name  : 'PassAcross',
  slots : WORDS,

  setup(_, { slots }) {
    const column   = useColumn()
    const chosen   = ref(found.OPENS.key)
    const crossing = computed(() => found.CROSSINGS.find(each => each.key === chosen.value) ?? found.OPENS)
    const pick     = (key: string): void => { chosen.value = key }
    return () => (
      <div>
        {slots.default?.()}
        <div class={PARTS.base()}>
          <div class={PARTS.controls()}>
            <Menu groups={offered()} label='pick another pass' onUpdate:picked={pick} picked={crossing.value.key} />
            {keyed(crossing.value)}
          </div>
          <div class={LOOK.chart()} ref={column.box}>{plate(crossing.value, column.across.value)}</div>
          {everyValue(() => table(crossing.value))}
        </div>
      </div>
    )
  }
})
