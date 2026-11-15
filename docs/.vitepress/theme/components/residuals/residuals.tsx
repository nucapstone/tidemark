import { WORDS, everyValue, markKey }       from '@tidemark/kit/chrome'
import { Choice }                           from '@tidemark/kit/controls'
import * as svg                             from '@tidemark/kit/drawing'
import { type VNode, defineComponent, ref } from 'vue'

import { centimeters }                from '../../../lib/shared/common/lengths.ts'
import * as residuals                 from '../../../lib/shared/residuals/residuals.ts'
import { LOOK, sketched, useColumn, useLayout } from '../../shared/drawn.tsx'
import { pickOf }                     from '../../shared/picks.ts'
import { PARTS }                      from './parts.ts'

/**
 * How a reach reads on the choice above the figure, in centimeters either
 * side of zero.
 */
const reachNamed = (axis: residuals.Axis): string => axis === 'all' ? 'All' : `±${centimeters(Number(axis), { trimmed: true })}`

/**
 * The words a reader takes from one gauge's row, opening on the words the row
 * draws in the order it draws them, its name, the words beside it, and its
 * pass count, then whether it is an anchor or a target, its median and
 * spread, and the uncertainty of an uncertain anchor's offset.
 */
function described(gauge: residuals.Gauge): string {
  const drawn = [gauge.label, residuals.besideOf(gauge), `${gauge.passes} passes`].filter(Boolean).join(', ')
  const said  = `${drawn}. ${gauge.anchor ? 'Anchor' : 'Target'}. Median ${centimeters(gauge.median, { signed: true })}, `
    + `median absolute deviation ${centimeters(gauge.mad)}.`
  return gauge.uncertain && gauge.offset !== null ? `${said} NAVD 88 offset ±${centimeters(gauge.offset)}.` : said
}

/**
 * Sets a space between each of the `words` a row draws, which a drawing never
 * renders outside a `text`, so the row's text content reads as the separate
 * words it draws.
 */
const spaced = (words: VNode[]): (VNode | string)[] => words.flatMap((word, at) => at === 0 ? [word] : [' ', word])

/**
 * An arrow at the axis's edge on the side a median or an offset's end falls
 * past it.
 */
function past(tuning: residuals.Tuning, side: -1 | 1, y: number): VNode {
  const { arrow, left, right, width } = tuning
  const edge = side > 0 ? width - right : left
  return (
    <path
      class={PARTS.past()}
      d={svg.polygon([[edge, y - arrow.half], [edge + arrow.long * side, y], [edge, y + arrow.half]])}
      data-part='past'
    />
  )
}

/**
 * The dashed bracket of an uncertain anchor's offset either side of its
 * median, with an arrow at each end the axis cuts that the median's own arrow
 * does not already mark.
 */
function bracketed(gauge: residuals.Gauge, scale: residuals.Scale, tuning: residuals.Tuning, middle: number): VNode[] {
  if (!gauge.uncertain || gauge.offset === null) return []
  const [low, high] = [gauge.median - gauge.offset, gauge.median + gauge.offset]
  return [
    <rect
      class={PARTS.offset()}
      data-part='offset'
      height={tuning.bracket}
      width={svg.fmt(scale.x(high) - scale.x(low))}
      x={svg.fmt(scale.x(low))}
      y={middle - tuning.bracket / 2}
    />,
    ...residuals.cutsOf(gauge, scale).map(side => past(tuning, side, middle))
  ]
}

/**
 * One gauge's row, its name and the words beside it, its pass count ending
 * `inset` pixels in from the right edge, the dashed bracket of an uncertain
 * anchor's offset, and its median as a point on the line of its median
 * absolute deviation, filled where the lab rates the gauge high and hollow
 * otherwise, or an arrow where the median falls past the axis. The name sits
 * wrapped beside the plot, the plot midway down the row, or on one line
 * above it where the layout stacks them, with the words beside it on a line
 * of their own beneath the name either way. A press on the row picks its
 * gauge for every figure.
 */
function row(gauge: residuals.Gauge, scale: residuals.Scale, tuning: residuals.Tuning, y: number): VNode {
  const { inset, lined, middle: down, named, point, stacked, width, worded } = tuning
  const tall   = residuals.tallOf(gauge, tuning)
  const lines  = residuals.linesOf(gauge)
  const middle = stacked ? y + down + tall - tuning.row : y + tall / 2
  const side   = residuals.besideOf(gauge)
  const off    = scale.past(gauge.median)
  const mark   = (
    <g class={PARTS.row()} data-part='row' {...pickOf(gauge.station, described(gauge))}>
      <rect class={PARTS.hit()} height={tall} width={width} x={0} y={y} />
      <title>{described(gauge)}</title>
      {spaced([
        ...(stacked ? [gauge.label] : lines).map((line, index) => (
          <text class={PARTS.name()} x={inset} y={y + named + index * lined}>{line}</text>
        )),
        ...side
          ? [<text
              class={LOOK.label()}
              data-part='label'
              x={inset}
              y={y + named + (stacked ? worded : lines.length * lined)}
            >
              {side}
            </text>]
          : [],
        <text class={LOOK.label()} data-part='label' text-anchor='end' x={width - inset} y={middle + 4}>{String(gauge.passes)}</text>
      ])}
      {bracketed(gauge, scale, tuning, middle)}
      {off
        ? past(tuning, off, middle)
        : [
          <path
            class={PARTS.spread()}
            d={svg.level(middle, scale.x(gauge.median - gauge.mad), scale.x(gauge.median + gauge.mad))}
            stroke-linecap='round'
          />,
          <circle
            class={gauge.tier === 'high' ? PARTS.median() : PARTS.hollow()}
            cx={svg.fmt(scale.x(gauge.median))}
            cy={middle}
            data-part={gauge.tier === 'high' ? 'median' : 'hollow'}
            r={point}
          />
        ]}
    </g>
  )
  return <g role='listitem'>{mark}</g>
}

/**
 * Where a tick's label anchors on its tick, at its start on the axis's left
 * end and at its end on the right end, so a label at either end stays over
 * the plot, and at its middle everywhere else.
 */
const edgeAnchor = (tick: number, reach: number): 'end' | 'middle' | 'start' =>
  Math.abs(tick) < reach ? 'middle' : tick < 0 ? 'start' : 'end'

/**
 * The goal's band either side of zero, the residual axis's gridlines and
 * ticks, each tick's label in centimeters, and one line of heads over the
 * names, the residuals, and the pass counts, the head over the residuals
 * centered on the plot and the head over the counts set to end where they
 * end.
 */
function frame(scale: residuals.Scale, tuning: residuals.Tuning, bottom: number): VNode[] {
  const { inset, left, right, top, width } = tuning
  const [from, to] = [scale.x(-residuals.GOAL), scale.x(residuals.GOAL)]
  return [
    <rect class={PARTS.goal()} height={bottom - top + 6} width={svg.fmt(to - from)} x={svg.fmt(from)} y={top - 6} />,
    <path class={PARTS.goalEdge()} d={`${svg.plumb(from, top - 6, bottom)} ${svg.plumb(to, top - 6, bottom)}`} />,
    <text class={PARTS.goalLabel()} text-anchor='middle' x={svg.fmt((from + to) / 2)} y={top - 10}>{`±${residuals.GOAL} cm goal`}</text>,
    ...residuals.ticksOf(scale.reach).flatMap(tick => [
      <path class={tick === 0 ? PARTS.zero() : PARTS.grid()} d={svg.plumb(scale.x(tick), top - 6, bottom)} />,
      <text class={LOOK.label()} text-anchor={edgeAnchor(tick, scale.reach)} x={svg.fmt(scale.x(tick))} y={bottom + 16}>
        {tick === 0 ? '0' : centimeters(tick, { trimmed: true })}
      </text>
    ]),
    <text class={PARTS.head()} x={inset} y={18}>Gauge</text>,
    <text class={PARTS.head()} text-anchor='middle' x={svg.fmt((left + width - right) / 2)} y={18}>SWOT - Gauge</text>,
    <text class={PARTS.head()} text-anchor='end' x={width - inset} y={18}>Passes</text>
  ]
}

/**
 * Every gauge's residuals on one axis at the layout `tuning` sets out, the
 * anchors in a section apart from the targets, each ordered by its median and
 * named above the hairline that opens it, with a gap before the targets.
 */
function plate(axis: residuals.Axis, tuning: residuals.Tuning): VNode {
  const { heading, inset, parted, top, width } = tuning
  const scale = residuals.scaleOf(axis, tuning)
  const rows: VNode[] = []
  let y = top
  for (const [index, section] of residuals.sectionsOf().entries()) {
    if (index > 0) y += parted
    rows.push(
      <text class={PARTS.section()} data-part='section' x={inset} y={y + 16}>{section.label}</text>,
      <path class={PARTS.divider()} d={svg.level(y + heading - 6, inset, width - inset)} data-part='divider' />
    )
    y += heading
    for (const gauge of section.gauges) {
      rows.push(row(gauge, scale, tuning, y))
      y += residuals.tallOf(gauge, tuning)
    }
  }
  return (
    <svg
      aria-label="Each gauge's median residual and median absolute deviation against the ±5 cm goal"
      role='list'
      viewBox={`0 0 ${width} ${y + 24}`}
    >
      {frame(scale, tuning, y)}
      {rows}
    </svg>
  )
}

/**
 * The key to the figure's marks, each named once a reader reaches for it.
 */
const key = (): VNode => markKey(PARTS.key(), [
  { mark: sketched([<circle class={PARTS.median()} cx={10} cy={10} r={5} />]), name: 'Median, rated high' },
  { mark: sketched([<circle class={PARTS.hollow()} cx={10} cy={10} r={5} />]), name: 'Median, lower quality or pending' },
  { mark: sketched([<path class={PARTS.spread()} d={svg.level(10, 2, 18)} stroke-linecap='round' />]), name: 'Median absolute deviation' },
  { mark: sketched([<rect class={PARTS.offset()} height={10} width={16} x={2} y={5} />]), name: 'NAVD 88 offset' },
  { mark: sketched([<path class={PARTS.past()} d={svg.polygon([[8, 5], [16, 10], [8, 15]])} />]), name: 'Past the axis' }
])

/**
 * Every gauge's numbers as a table, in the order the figure sets them.
 */
const table = (): VNode[] => [
  <table>
    <thead>
      <tr>{['Gauge', 'Kind', 'Median', 'MAD', 'Passes', 'Offset'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {residuals.sectionsOf().flatMap(section => section.gauges).map(gauge => (
        <tr>
          <td>{gauge.label}</td>
          <td>{residuals.kindOf(gauge)}</td>
          <td>{centimeters(gauge.median, { signed: true })}</td>
          <td>{centimeters(gauge.mad)}</td>
          <td>{gauge.passes}</td>
          <td>{gauge.offset === null ? '' : `±${centimeters(gauge.offset)}`}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * The residuals figure, each gauge's median residual as a point on the line of
 * its median absolute deviation, the anchors apart from the targets, the lower
 * quality and pending gauges hollow and named, an uncertain anchor's NAVD 88
 * offset bracketed, under a choice of how far the axis reaches beside the key
 * to its marks, drawn at the column's width with each name set above its
 * plot where the column runs narrow, over every gauge's numbers folded shut
 * as a table, after the section's own words.
 */
export const GaugeResiduals = defineComponent({
  name  : 'GaugeResiduals',
  slots : WORDS,

  setup(_, { slots }) {
    const column = useColumn(residuals.WIDE_FROM)
    const chosen = ref<residuals.Axis>(residuals.OPENS)
    const choice = new Choice(chosen, residuals.AXES)
    const tuning = useLayout(residuals.TUNINGS, column.narrow, column.across)
    return () => (
      <div>
        {slots.default?.()}
        <div class={PARTS.base()}>
          <div class={PARTS.controls()}>
            {choice.pills('Axis', reachNamed)}
            {key()}
          </div>
          <div class={LOOK.chart()} ref={column.box}>{plate(chosen.value, tuning.value)}</div>
          {everyValue(table)}
        </div>
      </div>
    )
  }
})
