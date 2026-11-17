import { Reach, WORDS }                from '@tidemark/kit/chrome'
import * as svg                        from '@tidemark/kit/drawing'
import { type VNode, defineComponent } from 'vue'

import { centimeters, figure }               from '../../../lib/shared/common/lengths.ts'
import * as gauges                           from '../../../lib/shared/findings/gauges.ts'
import * as found                            from '../../../lib/shared/findings/traces.ts'
import * as drawn                            from './figure.tsx'
import { HUES, type Hue }                    from './marks.tsx'
import { type Dock, type Family, useFamily } from './page.ts'
import { hueOf, timelineOf }                 from './timeline.tsx'

/**
 * How far past its usual residual a gauge's bar reaches before it is held at
 * the plot's edge with its value, in centimeters.
 */
const REACH = 40
/**
 * How tall each gauge's row of bars stands, in pixels.
 */
const ROW = 28
/**
 * How wide a letter of a gauge's name sets in the bars' 13 px text serif, in
 * pixels.
 */
const LETTER = 6.6

/**
 * Sets every gauge on `crossing` as a table, from south to north.
 */
const gaugesTable = (crossing: found.Crossing): VNode[] => drawn.tableOf(
  ['Gauge', 'Kind', 'SWOT − Gauge', 'Uncertainty', 'Screen'],
  crossing.traces.map(trace => [
    found.namedOf(trace.station),
    gauges.tracedOf(trace.station).where.anchor ? 'Anchor' : 'Target',
    signed(trace.residual),
    `±${centimeters(trace.uncertainty)}`,
    trace.screened ? 'Set aside' : 'Kept'
  ])
)

/**
 * Writes a length in centimeters with its sign.
 */
const signed = (value: number): string => centimeters(value, { signed: true })

/**
 * Cuts a gauge's name to the letters `width` pixels hold, keeping its start
 * and closing on an ellipsis where it runs longer.
 */
function cut(name: string, width: number): string {
  const most = Math.floor(width / LETTER)
  return name.length <= most ? name : `${name.slice(0, most - 1).trimEnd()}…`
}

/**
 * Every gauge on `crossing` the screen keeps.
 */
const keptOn = (crossing: found.Crossing): found.Trace[] => crossing.traces.filter(trace => !trace.screened)

/**
 * Leads the figure with the median of how far each gauge on the crossing the
 * screen keeps sits from its own usual residual, over how many of them sit on
 * its side.
 */
function crossingReadout(family: Family, crossing: found.Crossing): VNode {
  const kept = keptOn(crossing)
  if (kept.length === 0) return drawn.readout(0, ['Every gauge set aside by the screen'], family, 'text-quiet')
  const away = gauges.leanOf(crossing)
  const same = kept.filter(trace => Math.sign(gauges.departureOf(trace)) === Math.sign(away))
  const side = away >= 0 ? 'above' : 'below'
  const said = `${same.length} of ${kept.length} gauges ${side} their usual`
  return drawn.readout(away, [said], family)
}

/**
 * Sets the card a gauge's bar opens, naming the gauge over its kind, an
 * anchor or a target, then SWOT less the gauge with its uncertainty, in the
 * hue of the bar, SWOT's height and the gauge's level on NAVD 88, the
 * median across the gauges on `crossing` the card closes on, and the
 * median anchor offset.
 */
function gaugeCard(trace: found.Trace, crossing: found.Crossing, card: drawn.Facts, dock: Dock): VNode {
  const kind = gauges.tracedOf(trace.station).where.anchor ? 'anchor' : 'target'
  return drawn.factsCard({
    hue      : trace.screened ? null : hueOf(gauges.departureOf(trace)),
    named    : found.namedOf(trace.station),
    tag      : kind,
    measured : [
      {
        name   : 'SWOT − Gauge',
        role   : 'leads',
        signed : true,
        spread : trace.uncertainty,
        value  : trace.residual
      },
      { name: 'SWOT', value: trace.height },
      { name: 'Gauge', value: trace.level }
    ],
    reading: [
      {
        name   : 'Median across the gauges',
        role   : 'against',
        signed : true,
        value  : found.offsetOf(crossing.traces)
      }
    ]
  }, card, dock)
}

/**
 * Opens the line at the bars' foot on the gauge reached or picked, its name,
 * its usual residual, and how far this pass sits from it.
 */
function gaugeLine(crossing: found.Crossing, station: string): VNode {
  const trace = crossing.traces.find(each => each.station === station)
  if (!trace) return drawn.footOf('Press a gauge', '')
  const { usual } = gauges.tracedOf(trace.station)
  return drawn.footOf(
    `${found.namedOf(trace.station)} · usual ${signed(usual)}`,
    `${signed(trace.residual)} · ${signed(gauges.departureOf(trace))} from usual`
  )
}

/**
 * Draws one side of the tally's bar in `hue`, scaled from its `origin` to
 * `share` of `width`.
 */
const sideOf = (hue: Hue, share: number, origin: string, width: number): VNode => (
  <rect class={[HUES[hue].dot, drawn.MOVE]} height={8}
    style={{ transform: `scaleX(${share.toFixed(4)})`, transformOrigin: origin }} width={width} />
)

/**
 * Splits one bar where the gauges the screen keeps below their usual meet
 * those above it, each side named with its count.
 */
function tallyOf(crossing: found.Crossing, width: number): VNode {
  const kept  = keptOn(crossing)
  const below = kept.filter(trace => gauges.departureOf(trace) < 0).length
  const above = kept.length - below
  const share = kept.length > 0 ? below / kept.length : 0.5
  return (
    <svg aria-label={`${below} gauges below their usual, ${above} above`} class='block h-auto w-full'
      role='img' viewBox={`0 0 ${width} 40`}>
      {sideOf('toronto', share, 'left', width)}
      {sideOf('apricot', 1 - share, 'right', width)}
      <text class={['caps tabular-nums', HUES.toronto.label]} x={0} y={30}>
        {`${below} below their usual`}
      </text>
      <text class={['caps tabular-nums', HUES.apricot.label]} text-anchor='end' x={width} y={30}>
        {`${above} above`}
      </text>
    </svg>
  )
}

/**
 * Where a gauge's row of the bars sits: the room its name takes and the
 * row's width, in pixels, the scale placing a departure across it, and how
 * far down the drawing it stands.
 */
interface Place {
  names : number
  width : number
  x     : (value: number) => number
  y     : number
}

/**
 * Draws one gauge's row of the bars: its name, its bar from its usual
 * residual in the quiet ink where the screen sets the pass aside there, and
 * how far it sits from it, a pointer resting on the row reaching the gauge
 * and opening `card` on it, and a press picking it for the page.
 */
function barOf(trace: found.Trace, reach: Reach<string>, card: drawn.Facts, place: Place): VNode {
  const { names, width, x, y } = place
  const away  = gauges.departureOf(trace)
  const [end, zero] = [x(away), x(0)]
  const above = away >= 0
  const on    = trace.station === reach.shown.value
  const past  = Math.abs(away) > REACH ? (above ? '› ' : '‹ ') : ''
  const name  = found.namedOf(trace.station)
  const shown = cut(name, names)
  // The label opens on the words the bar draws, then names a cut gauge in full, and the figure's text
  // opens on a space SVG never draws, so a figure with no sign stays a word apart from the name.
  const aside = trace.screened ? ', set aside by the screen' : ''
  const label = `${shown}, ${signed(away)} from usual${aside}${shown === name ? '' : `, ${name}`}`
  const hue   = trace.screened ? { dot: 'fill-quiet', label: 'fill-quiet' } : HUES[hueOf(away)]
  return (
    <g {...drawn.pickOf(trace.station, label)}
      class={drawn.MOVE} data-part='bar' key={trace.station}
      style={{ transform: drawn.at(0, y) }}
      onPointerenter={(event: PointerEvent) => {
        reach.hold(trace.station)
        card.open(trace, event.currentTarget as SVGElement)
      }}
      onPointerleave={() => {
        reach.release()
        card.release()
      }}>
      <rect class={on ? 'veil-ink/6' : 'fill-transparent'} height={ROW - 2} width={width} />
      <text class={['fill-ink text-13', on ? 'font-600' : '']} x={0} y={18}>
        {shown}
      </text>
      <rect class={[hue.dot, drawn.MOVE]} data-mark={trace.screened ? 'screened' : undefined} height={12}
        style={{ transform: `translateX(${svg.fmt(Math.min(end, zero))}px)` }}
        width={svg.fmt(Math.max(1.5, Math.abs(end - zero)))} y={7} />
      <text class={['font-numerals text-11 tabular-nums', hue.label]}
        text-anchor={above ? 'start' : 'end'}
        x={svg.fmt(above ? Math.max(end, zero) + 6 : Math.min(end, zero) - 6)} y={17}>
        {` ${past}${figure(away, { signed: true })}`}
      </text>
    </g>
  )
}

/**
 * Draws every gauge on `crossing` as one bar from its usual residual, sorted
 * from the furthest below to the furthest above, each row traveling to its
 * new place as the pass changes, a pointer on a row opening `card` on its
 * gauge.
 */
function barsOf(
  family   : Family,
  crossing : found.Crossing,
  reach    : Reach<string>,
  card     : drawn.Facts,
  width    : number
): VNode {
  const sorted = crossing.traces.toSorted((a, b) => gauges.departureOf(a) - gauges.departureOf(b))
  const names  = family.narrow.value ? Math.round(width * 0.36) : 230
  const [left, right] = [names + 56, width - 50]
  const most   = Math.min(REACH, Math.max(10, ...sorted.map(trace => Math.abs(gauges.departureOf(trace)))))
  const x      = (value: number): number =>
    svg.lerp(left, right, (svg.clamp(value, -most, most) + most) / (2 * most))
  const tall   = 26 + sorted.length * ROW
  return (
    <svg aria-label={`Each gauge pass ${crossing.pass} crossed, against its own usual`}
      class='block h-auto w-full select-none' role='group' viewBox={`0 0 ${width} ${tall}`}>
      <path class='pen-celadon-shown stroke-2' d={svg.plumb(x(0), 16, tall)} />
      <text class='caps fill-celadon-text' text-anchor='middle' x={svg.fmt(x(0))} y={10}>Its usual</text>
      {sorted.map((trace, index) => barOf(trace, reach, card, { names, width, x, y: 22 + index * ROW }))}
    </svg>
  )
}

/**
 * One pass across the gauges, the pass the page's filter picks or the
 * crossing of three gauges or more nearest it, led by the median of how far
 * its gauges sit from their usual residual, over every such pass along time
 * as a stem of how its gauges lean, the pass shown in the ink, and over its
 * gauges sorted from below their usual to above under the tally of each
 * side, a press on a stem picking its pass, and a pointer on a gauge opening
 * a card of its numbers and a press picking the gauge for the page, with
 * every gauge's numbers folded shut as a table.
 */
export const PassAcross = defineComponent({
  name  : 'PassAcross',
  slots : WORDS,

  setup(_, { slots }) {
    const family = useFamily()
    const reach  = new Reach(family.station)
    const card   = drawn.useFacts()
    return () => {
      const crossing = gauges.crossedOf(family.crossing.value, family.station.value)
      const width    = family.full.value
      const at       = gauges.LEANS.findIndex(each => each.crossing === crossing)
      const counted  = `${at + 1} of ${gauges.LEANS.length}`
      const gauged   = (
        <div class='grid gap-12'>
          {tallyOf(crossing, width)}
          {barsOf(family, crossing, reach, card, width)}
        </div>
      )
      const day      = `${found.dayOf(crossing)} · pass ${crossing.pass}`
      return (
        <div>
          {slots.default?.()}
          {drawn.figureOf(family, 'crossing', [
            drawn.head(family, crossingReadout(family, crossing)),
            drawn.cardOf('Every pass, along time', counted, timelineOf(crossing, width)),
            drawn.cardOf('Each gauge against its usual', day, gauged, gaugeLine(crossing, reach.shown.value))
          ], () => gaugesTable(crossing))}
          {card.shown(trace => gaugeCard(trace, crossing, card, family.dock))}
        </div>
      )
    }
  }
})
