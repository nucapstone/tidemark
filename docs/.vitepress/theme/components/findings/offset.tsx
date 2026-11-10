import * as svg  from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import * as found          from '../../../lib/shared/findings/traces.ts'
import { LOOK }            from '../../shared/drawn.tsx'
import { HEADED, PARTS }   from './parts.tsx'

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
 * wide, under the offset, their median, and a band of one median absolute
 * deviation either side, reaching six deviations, and at least 10 cm, either
 * side of the median, with a count at each edge of the passes beyond it.
 */
export function strip(traces: readonly found.Trace[], width: number, picked: string): VNode {
  const { mad, median } = found.spreadOf(traces.map(trace => trace.residual))
  const reach  = Math.max(10, 6 * mad)
  const [lo, hi] = [median - reach, median + reach]
  const x      = (value: number): number => svg.lerp(FRAME.left, width - FRAME.right, (svg.clamp(value, lo, hi) - lo) / (hi - lo))
  const base   = FRAME.strip - FRAME.bottom
  const marks  = stacked(traces, lo, hi).flatMap(({ below, middle, trace }) => {
    const [cx, cy] = [svg.fmt(x(middle)), svg.fmt(base - 4 - below * 5)]
    return [
      <circle class={HEADED[found.headingOf(trace)].point} cx={cx} cy={cy} data-part='stacked' r={2} />,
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
      <text class={PARTS.corner()} x={svg.fmt(x(median) + 6)} y={FRAME.top - 16}>{`Offset, the median of ${traces.length} passes, ${found.centimeters(median, { signed: true })}`}</text>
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
