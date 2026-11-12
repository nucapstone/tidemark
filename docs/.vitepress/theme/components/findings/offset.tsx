import type { Card } from '@tidemark/kit/chrome'
import * as svg  from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import * as found          from '../../../lib/shared/findings/traces.ts'
import { LOOK, screenedAt, sketched } from '../../shared/drawn.tsx'
import { HEADED, PARTS, type Row, legendCard, lined, passPointAt } from './parts.tsx'

/**
 * Where the strip's plot sits inside its plate, in pixels from each edge, and
 * how tall the plate stands.
 */
const FRAME = { bottom: 34, left: 52, right: 14, strip: 150, top: 34 }

/**
 * Every pass whose residual falls from `lo` to `hi`, lowest first, beside the
 * middle of the sixtieth of that reach it falls in and how many passes sit
 * beneath it there.
 */
function stacked(traces: readonly found.Trace[], lo: number, hi: number): { below: number, middle: number, trace: found.Trace }[] {
  const counts = new Map<number, number>()
  return traces
    .filter(trace => trace.residual >= lo && trace.residual <= hi)
    .toSorted((a, b) => a.residual - b.residual)
    .map(trace => {
      const bin   = Math.min(59, Math.floor((trace.residual - lo) / (hi - lo) * 60))
      const below = counts.get(bin) ?? 0
      counts.set(bin, below + 1)
      return { below, middle: lo + (bin + 0.5) / 60 * (hi - lo), trace }
    })
}

/**
 * Every pass's residual stacked by value in bins a sixtieth of the reach
 * wide, each the screen sets aside a cross, under the offset, the median of
 * the passes the screen keeps, and a band of one median absolute deviation of
 * those passes either side, reaching six deviations, and at least 10 cm,
 * either side of the median, with a count at each edge of the passes beyond
 * it.
 */
export function strip(traces: readonly found.Trace[], width: number, picked: string): VNode {
  const kept = found.keptOf(traces)
  const { mad, median } = found.spreadOf(kept)
  const reach  = Math.max(10, 6 * mad)
  const [lo, hi] = [median - reach, median + reach]
  const x      = (value: number): number => svg.lerp(FRAME.left, width - FRAME.right, (svg.clamp(value, lo, hi) - lo) / (hi - lo))
  const base   = FRAME.strip - FRAME.bottom
  const marks  = stacked(traces, lo, hi).flatMap(({ below, middle, trace }) => {
    const at = [x(middle), base - 4 - below * 5] as const
    const [cx, cy] = at.map(svg.fmt)
    return [
      trace.screened ? screenedAt(at, 2, { 'data-part': 'stacked' }) : <circle class={HEADED[found.headingOf(trace)].point} cx={cx} cy={cy} data-part='stacked' r={2} />,
      found.keyOf(trace) === picked ? <circle class={PARTS.picked()} cx={cx} cy={cy} r={4.5} /> : null
    ]
  })
  const [below, above] = [traces.filter(trace => trace.residual < lo).length, traces.filter(trace => trace.residual > hi).length]
  return (
    <svg aria-label='Every pass’s residual stacked by value, and their median, the offset' role='img' viewBox={`0 0 ${width} ${FRAME.strip}`}>
      <rect class={PARTS.strip()} height={base - FRAME.top + 10} width={svg.fmt(x(median + mad) - x(median - mad))} x={svg.fmt(x(median - mad))} y={FRAME.top - 10} />
      <path class={PARTS.zero()} d={svg.level(base, FRAME.left, width - FRAME.right)} />
      {marks}
      <path class={PARTS.offset()} d={svg.plumb(x(median), FRAME.top - 14, base)} />
      <text class={PARTS.corner()} x={svg.fmt(x(median) + 6)} y={FRAME.top - 16}>{`Offset, the median of ${kept.length} kept passes, ${found.centimeters(median, { signed: true })}`}</text>
      {[lo, median, hi].map(value => (
        <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(value))} y={FRAME.strip - 12}>{found.centimeters(value, { signed: true })}</text>
      ))}
      {below ? <text class={LOOK.label()} x={FRAME.left} y={base - 10}>{`← ${below} below`}</text> : null}
      {above ? <text class={LOOK.label()} text-anchor='end' x={width - FRAME.right} y={base - 10}>{`${above} above →`}</text> : null}
    </svg>
  )
}

/**
 * The steps one pass's height took from the ellipsoid to its residual, each
 * the median over the pass's samples of what the step adds, its value flush
 * right in centimeters and the residual, the last step, set apart as the
 * result.
 */
export function receipt(trace: found.Trace): VNode {
  const steps = found.stepsOf(trace)
  return (
    <table class={PARTS.receipt()} data-part='receipt'>
      <caption class={PARTS.said()}>{`${found.passNamed(trace)}, ${found.productOf(trace)}`}</caption>
      <tbody>
        {steps.map((step, index) => {
          const result = index === steps.length - 1 ? PARTS.result() : ''
          return (
            <tr data-part={result ? 'result' : undefined} data-total={step.total ? '' : undefined}>
              <td class={result}>{step.sign}</td>
              <td class={result}>{step.label}</td>
              <td class={[PARTS.value(), result]}>{found.centimeters(step.value)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/**
 * The card a pass opens, naming its day, cycle, pass, and heading over a
 * column read like the figure's key, each row the mark the figure draws beside
 * its name and its value at the pass: SWOT's height and the gauge's level on
 * NAVD 88, SWOT less the gauge, the median of the heading's passes the
 * screen keeps, the offset, and the median anchor offset.
 */
export function passCard(trace: found.Trace, traces: readonly found.Trace[], card: Card<found.Trace>): VNode {
  const heading = found.headingOf(trace)
  const parts   = HEADED[heading]
  const rows: Row[] = [
    [sketched([<path class={parts.bar} d={svg.plumb(10, 3, 17)} />, <circle class={parts.point} cx={10} cy={10} r={4} />]), 'SWOT', `${found.centimeters(trace.height)} ±${found.centimeters(trace.uncertainty)}`],
    [sketched([<circle class={PARTS.level()} cx={10} cy={10} r={4} />]), 'Gauge', found.centimeters(trace.level)],
    [sketched([passPointAt(trace, [10, 10], false)]), trace.screened ? 'SWOT - Gauge, set aside' : 'SWOT - Gauge', found.centimeters(trace.residual, { signed: true })],
    [lined(parts.run), `${heading === 'north' ? 'Northbound' : 'Southbound'} median`, found.centimeters(found.offsetOf(traces.filter(each => found.headingOf(each) === heading)), { signed: true })],
    [lined(PARTS.offset()), 'Offset', found.centimeters(found.offsetOf(traces), { signed: true })],
    [lined(PARTS.dotted()), 'Median anchor offset', found.centimeters(found.ANCHOR_OFFSET, { signed: true })]
  ]
  return legendCard(found.passNamed(trace), rows, card)
}
