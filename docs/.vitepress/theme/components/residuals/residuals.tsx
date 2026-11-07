import { Choice }                         from '@tidemark/kit/controls'
import * as svg                           from '@tidemark/kit/drawing'
import { type VNode, defineComponent, ref } from 'vue'

import * as residuals from '../../../lib/shared/residuals/residuals.ts'
import { PARTS }      from './parts.ts'

/**
 * How each reach reads on the choice above the figure.
 */
const SAID: Readonly<Record<residuals.Axis, string>> = { 25: '±25 cm', 100: '±1 m', 300: '±3 m', all: 'All' }

/**
 * The words a reader takes from one gauge's row, its name, what kind of gauge
 * it is, its median and spread, and the uncertainty of an uncertain anchor's
 * offset.
 */
function described(gauge: residuals.Gauge): string {
  const kind = [gauge.anchor ? 'Anchor' : 'Target', residuals.besideOf(gauge)].filter(Boolean).join(', ')
  const said = `${gauge.name}. ${kind}. Median ${residuals.spoken(gauge.median)}, `
    + `median absolute deviation ${residuals.spoken(gauge.mad)}, over ${gauge.passes} passes.`
  return gauge.uncertain && gauge.offset !== null ? `${said} NAVD 88 offset ±${residuals.spoken(gauge.offset)}.` : said
}

/**
 * An arrow at the axis's edge on the side a median falls past it.
 */
function past(side: -1 | 1, y: number): VNode {
  const { arrow, left, right, width } = residuals.TUNING
  const edge = side > 0 ? width - right : left
  return (
    <path
      class={PARTS.past()}
      d={`M${svg.xy([edge, y - arrow.half])} L${svg.xy([edge + arrow.long * side, y])} L${svg.xy([edge, y + arrow.half])} Z`}
      data-part='past'
    />
  )
}

/**
 * One gauge's row, its name and the words beside it, its pass count at the
 * right, the dashed bracket of an uncertain anchor's offset, and its median as
 * a point on the line of its median absolute deviation, filled where the lab
 * rates the gauge high and hollow otherwise, or an arrow where the median
 * falls past the axis.
 */
function row(gauge: residuals.Gauge, scale: residuals.Scale, y: number): VNode {
  const { bracket, gap, inset, left, point, right, row: tall, width } = residuals.TUNING
  const middle = y + tall / 2
  const side   = residuals.besideOf(gauge)
  const off    = scale.past(gauge.median)
  return (
    <g aria-label={described(gauge)} class={PARTS.row()} data-part='row' role='listitem' tabindex={0}>
      <title>{described(gauge)}</title>
      <rect class={PARTS.hit()} height={tall} width={width} x={0} y={y} />
      <text class={PARTS.name()} x={inset} y={middle + 4}>{gauge.name.replace(/, (ME|Maine)$/u, '')}</text>
      {side ? <text class={PARTS.label()} data-part='label' text-anchor='end' x={left - gap} y={middle + 4}>{side}</text> : null}
      <text class={PARTS.label()} data-part='label' x={width - right + gap} y={middle + 4}>{String(gauge.passes)}</text>
      {gauge.uncertain && gauge.offset !== null
        ? <rect
            class={PARTS.offset()}
            data-part='offset'
            height={bracket}
            width={svg.fmt(scale.x(gauge.median + gauge.offset) - scale.x(gauge.median - gauge.offset))}
            x={svg.fmt(scale.x(gauge.median - gauge.offset))}
            y={middle - bracket / 2}
          />
        : null}
      {off
        ? past(off, middle)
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
}

/**
 * The plate's frame, the goal's band either side of zero, the residual axis's
 * gridlines and ticks, and the heads over the residuals and the pass counts.
 */
function frame(scale: residuals.Scale, bottom: number): VNode[] {
  const { gap, left, right, top, width } = residuals.TUNING
  const [from, to] = [scale.x(-residuals.GOAL), scale.x(residuals.GOAL)]
  return [
    <rect class={PARTS.goal()} height={bottom - top + 6} width={svg.fmt(to - from)} x={svg.fmt(from)} y={top - 6} />,
    <path class={PARTS.goalEdge()} d={`${svg.plumb(from, top - 6, bottom)} ${svg.plumb(to, top - 6, bottom)}`} />,
    <text class={PARTS.goalLabel()} text-anchor='middle' x={svg.fmt((from + to) / 2)} y={top - 10}>{`±${residuals.GOAL} cm goal`}</text>,
    ...residuals.ticksOf(scale.reach).flatMap(tick => [
      <path class={tick === 0 ? PARTS.zero() : PARTS.grid()} d={svg.plumb(scale.x(tick), top - 6, bottom)} />,
      <text class={PARTS.label()} text-anchor='middle' x={svg.fmt(scale.x(tick))} y={bottom + 16}>
        {tick === 0 ? '0' : residuals.spoken(tick)}
      </text>
    ]),
    <text class={PARTS.label()} x={left} y={16}>SWOT less the gauge</text>,
    <text class={PARTS.label()} x={width - right + gap} y={16}>passes</text>
  ]
}

/**
 * Every gauge's residuals on one axis, the anchors in a section apart from the
 * targets, each ordered by its median.
 */
function plate(axis: residuals.Axis): VNode {
  const { inset, row: tall, top, width } = residuals.TUNING
  const scale = residuals.scaleOf(axis)
  const rows: VNode[] = []
  let y = top
  for (const section of residuals.sectionsOf()) {
    rows.push(<text class={PARTS.section()} data-part='section' x={inset} y={y + 14}>{section.label}</text>)
    y += tall
    for (const gauge of section.gauges) {
      rows.push(row(gauge, scale, y))
      y += tall
    }
  }
  return (
    <svg
      aria-label="Each gauge's median residual and median absolute deviation against the ±5 cm goal"
      role='list'
      viewBox={`0 0 ${width} ${y + 24}`}
    >
      {frame(scale, y)}
      {rows}
    </svg>
  )
}

/**
 * The residuals figure, each gauge's median residual as a point on the line of
 * its median absolute deviation, the anchors apart from the targets, the lower
 * quality and pending gauges hollow and named, an uncertain anchor's NAVD 88
 * offset bracketed, under a choice of how far the axis reaches.
 */
export const GaugeResiduals = defineComponent({
  name: 'GaugeResiduals',

  setup() {
    const chosen = ref<residuals.Axis>(residuals.OPENS)
    const choice = new Choice(chosen, residuals.AXES)
    return () => (
      <div class={PARTS.base()}>
        <div aria-label='Axis' class={PARTS.choice()} {...choice.group}>
          {residuals.AXES.map(axis =>
            <label class={PARTS.option()} {...choice.option(axis)}>
              {choice.radio(axis)}
              {SAID[axis]}
            </label>)}
        </div>
        <div class={PARTS.plate()}>{plate(chosen.value)}</div>
      </div>
    )
  }
})
