import { Card, Reach, WORDS, everyValue, markKey } from '@tidemark/kit/chrome'
import { Menu, type Offering }       from '@tidemark/kit/controls'
import * as svg                      from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref } from 'vue'

import * as found          from '../../../lib/shared/findings/traces.ts'
import { GAUGES }          from '../../../lib/shared/residuals/residuals.ts'
import { LOOK, screenedAt, screenedKey, sketched, useColumn } from '../../shared/drawn.tsx'
import { HEADED, PARTS, type Row, Scrub, anchorOffsetKey, carding, gridded, hairline, legendCard, lined, passMark, passPointAt, pointAt, scaled, titled } from './parts.tsx'

/**
 * Where the plot sits inside the plate, in pixels from each edge, and the
 * plate's height.
 */
const FRAME = { bottom: 120, left: 52, right: 14, tall: 340, top: 34 }
/**
 * How a gauge's name is set beneath its mark on one line, tilted `angle`
 * degrees up from the axis, `drop` pixels below the plot, each letter about
 * `letter` pixels wide in the label face, 11 px capitals tracked a tenth of an
 * em apart.
 */
const NAMES = { angle: 40, drop: 14, letter: 7.5 }
/**
 * The cosine and sine of `NAMES.angle`, the share of a name's length it
 * reaches left of its mark and below the plot.
 */
const [ACROSS, DOWN] = [Math.cos(NAMES.angle * Math.PI / 180), Math.sin(NAMES.angle * Math.PI / 180)]
/**
 * The most letters of a name the room beneath the plot holds at `NAMES.angle`.
 */
const LETTERS = Math.floor((FRAME.bottom - NAMES.drop - 6) / DOWN / NAMES.letter)

/**
 * A gauge's name cut to `LETTERS`, keeping its start and closing on an
 * ellipsis where it runs longer.
 */
const shortened = (name: string): string =>
  name.length <= LETTERS ? name : `${name.slice(0, LETTERS - 1).trimEnd()}…`
/**
 * The gauges the comparison holds as anchors, which the figure draws as
 * squares.
 */
export const ANCHORS = new Set(GAUGES.filter(each => each.anchor).map(each => each.station))

/**
 * The words naming a crossing in the menu, its day, its cycle and pass, the
 * way the satellite flew, and how many gauges it crossed.
 */
export const crossingNamed = (crossing: found.Crossing): string =>
  `${found.namedPass(crossing)}, ${crossing.traces.length} ${crossing.traces.length === 1 ? 'gauge' : 'gauges'}`

/**
 * One gauge on the crossing, a point with a bar of the height's own
 * uncertainty, a square at an anchor, drawn hollow at the plot's edge with its
 * value where its residual falls past `found.LIMIT` either side, as the
 * screen's cross there too where the screen sets the pass aside at the
 * gauge.
 */
function marked(trace: found.Trace, at: number, y: (value: number) => number, edge: [number, number]): VNode[] {
  const square = ANCHORS.has(trace.station)
  if (Math.abs(trace.residual) <= found.LIMIT) return passMark(trace, trace.residual, at, value => y(found.clipped(value)), { square })
  const point = [at, y(found.clipped(trace.residual))] as const
  return [
    <text class={LOOK.label()} data-part='past' text-anchor='middle' x={svg.fmt(at)} y={trace.residual > 0 ? edge[0] - 6 : edge[1] + 14}>
      {found.centimeters(trace.residual, { signed: true })}
    </text>,
    trace.screened ? screenedAt(point) : pointAt(PARTS.level(), point, square)
  ]
}

/**
 * Where a crossing's plate on a plate `width` pixels wide sets each gauge,
 * from south to north, and each residual, beside each gauge's name cut to
 * fit, the first mark set far enough in that no name reaches past the
 * plate's left edge.
 */
function laidOut(crossing: found.Crossing, width: number) {
  const traces  = crossing.traces
  const reached = traces.flatMap(trace => [trace.residual - trace.uncertainty, trace.residual + trace.uncertainty])
    .map(found.clipped)
  const bottom  = FRAME.tall - FRAME.bottom
  const { grid, y } = scaled([...reached, 0, found.ANCHOR_OFFSET], FRAME.top, bottom)
  const names   = traces.map(trace => shortened(found.namedOf(trace.station)))
  const [right, gaps] = [width - FRAME.right - 20, Math.max(1, traces.length - 1)]
  const left    = Math.max(FRAME.left + 20, ...names.map((name, index) => {
    const share = traces.length === 1 ? 0.5 : index / gaps
    return share === 1 ? 0 : (name.length * NAMES.letter * ACROSS + 4 - share * right) / (1 - share)
  }))
  const x = (index: number): number => svg.lerp(left, right, traces.length === 1 ? 0.5 : index / gaps)
  return { bottom, grid, names, x, y }
}

/**
 * SWOT less the gauge on NAVD 88 at every gauge one pass crossed, from south
 * to north under its title, beneath a dashed line at the median of those the
 * screen keeps, where it keeps one, and a dotted one at the median anchor
 * offset, each gauge named on one tilted line beneath its mark, cut to the
 * room the plate leaves, and a line down the plot through the gauge
 * `pointing` names.
 */
function plate(crossing: found.Crossing, width: number, pointing: number | null, scrub: Scrub): VNode {
  const traces = crossing.traces
  const { bottom, grid, names, x, y } = laidOut(crossing, width)
  const middle = found.offsetOf(traces)
  return (
    <svg {...scrub.plot} viewBox={`0 0 ${width} ${FRAME.tall}`}>
      {titled('SWOT - Gauge at each gauge the pass crossed', FRAME.left, width - FRAME.right)}
      {gridded(grid, y, FRAME.left, width - FRAME.right)}
      <text class={LOOK.label()} x={4} y={FRAME.top - 12}>cm</text>
      {Number.isNaN(middle) ? null : <path class={HEADED[crossing.heading].run} d={svg.level(y(found.clipped(middle)), FRAME.left, width - FRAME.right)} />}
      <path class={PARTS.dotted()} d={svg.level(y(found.ANCHOR_OFFSET), FRAME.left, width - FRAME.right)} data-part='anchor-offset' />
      {pointing === null ? null : hairline(x(pointing), FRAME.top, bottom)}
      {traces.flatMap((trace, index) => [
        <g data-index={index} data-part='gauge'>{marked(trace, x(index), y, [FRAME.top, bottom])}</g>,
        <text
          class={LOOK.label()}
          data-part='name'
          text-anchor='end'
          transform={`rotate(-${NAMES.angle} ${svg.fmt(x(index))} ${bottom + NAMES.drop})`}
          x={svg.fmt(x(index))}
          y={bottom + NAMES.drop}
        >
          {names[index]}
        </text>
      ])}
    </svg>
  )
}

/**
 * The card a gauge on the crossing opens, its whole name over a column read
 * like the figure's key, a square where it is an `anchor`, each row the mark the figure draws beside its name
 * and its value: SWOT less the gauge with its uncertainty, SWOT's height and
 * the gauge's level on NAVD 88, the median across the gauges where the screen
 * keeps one, and the median anchor offset.
 */
export function gaugeCard(trace: found.Trace, crossing: found.Crossing, anchor: boolean, card: Card<found.Trace>): VNode {
  const heading = HEADED[crossing.heading]
  const middle  = found.offsetOf(crossing.traces)
  const rows: Row[] = [
    [sketched([passPointAt(trace, [10, 10], anchor)]), trace.screened ? 'SWOT - Gauge, set aside' : 'SWOT - Gauge', `${found.centimeters(trace.residual, { signed: true })} ±${found.centimeters(trace.uncertainty)}`],
    [sketched([<path class={heading.bar} d={svg.plumb(10, 3, 17)} />]), 'SWOT', found.centimeters(trace.height)],
    [sketched([<circle class={PARTS.level()} cx={10} cy={10} r={4} />]), 'Gauge', found.centimeters(trace.level)],
    ...Number.isNaN(middle) ? [] : [[lined(heading.run), 'Median across the gauges', found.centimeters(middle, { signed: true })] as const],
    [lined(PARTS.dotted()), 'Median anchor offset', found.centimeters(found.ANCHOR_OFFSET, { signed: true })]
  ]
  return legendCard(`${found.namedOf(trace.station)}, ${anchor ? 'anchor' : 'target'}`, rows, card)
}

/**
 * The key to the figure's marks, each named once a reader reaches for it.
 */
export const keyed = (crossing: found.Crossing): VNode => markKey(PARTS.key(), [
  { mark: sketched([<circle class={HEADED[crossing.heading].point} cx={10} cy={10} r={4} />]), name: 'A network gauge' },
  { mark: sketched([<rect class={HEADED[crossing.heading].point} height={8} width={8} x={6} y={6} />]), name: 'An agency anchor' },
  { mark: sketched([<circle class={PARTS.level()} cx={10} cy={10} r={4} />]), name: `More than ${found.centimeters(found.LIMIT, { trimmed: true })} off` },
  screenedKey(),
  { mark: sketched([<path class={HEADED[crossing.heading].run} d={svg.level(10, 2, 18)} />]), name: 'The median across the gauges' },
  anchorOffsetKey()
])

/**
 * The crossings the menu offers, gathered under the year each fell in.
 */
export const offered = (): Offering[] => [...Map.groupBy(found.CROSSINGS, crossing => crossing.time.slice(0, 4))]
  .map(([year, crossings]) => ({
    label   : year,
    options : crossings.map(crossing => ({ hue: '', key: crossing.key, label: crossingNamed(crossing), mark: '' }))
  }))

/**
 * Every gauge on the crossing as a table, from south to north.
 */
export const table = (crossing: found.Crossing): VNode[] => [
  <table>
    <thead>
      <tr>{['Gauge', 'Kind', 'SWOT - Gauge', 'Uncertainty'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {crossing.traces.map(trace => (
        <tr>
          <td>{found.namedOf(trace.station)}</td>
          <td>{ANCHORS.has(trace.station) ? 'Anchor' : 'Target'}</td>
          <td>{found.centimeters(trace.residual, { signed: true })}</td>
          <td>{`±${found.centimeters(trace.uncertainty)}`}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * One pass at a time, picked from a menu, with SWOT less the gauge on NAVD 88
 * at every gauge it crossed from south to north, the anchors as squares and a
 * gauge more than 100 cm off drawn hollow at the plot's edge with its value,
 * the gauge nearest the pointer across the plot reached with a line through
 * it and a card on it, over every gauge's numbers folded shut as a table.
 */
export const PassAcross = defineComponent({
  name  : 'PassAcross',
  slots : WORDS,

  setup(_, { slots }) {
    const column   = useColumn()
    const chosen   = ref(found.OPENS.key)
    const crossing = computed(() => found.CROSSINGS.find(each => each.key === chosen.value) ?? found.OPENS)
    const reach    = new Reach<number>(ref(0))
    const card     = new Card<found.Trace>(svg.PAUSES.station)
    const scrub: Scrub = new Scrub(reach.picked, {
      ...carding(reach, card, () => crossing.value.traces, () => scrub),
      across  : true,
      label   : 'The gauge the figure reads out, nearest the pointer, stepped with the arrow keys',
      marks   : computed(() => {
        const { x, y } = laidOut(crossing.value, column.across.value)
        return crossing.value.traces.map((trace, index) => [index, [x(index), y(found.clipped(trace.residual))]] as const)
      }),
      valueText : index => found.namedOf(crossing.value.traces[index]!.station)
    })
    const pick = (key: string): void => {
      chosen.value         = key
      reach.picked.value   = 0
      reach.pointing.value = null
    }
    return () => (
      <div>
        {slots.default?.()}
        <div class={PARTS.base()}>
          <div class={PARTS.controls()}>
            <Menu groups={offered()} label='pick another pass' onUpdate:picked={pick} picked={crossing.value.key} />
            {keyed(crossing.value)}
          </div>
          <div class={LOOK.chart()} ref={column.box}>{plate(crossing.value, column.across.value, reach.pointing.value, scrub)}</div>
          {everyValue(() => table(crossing.value))}
          {card.shown(trace => gaugeCard(trace, crossing.value, ANCHORS.has(trace.station), card))}
        </div>
      </div>
    )
  }
})
