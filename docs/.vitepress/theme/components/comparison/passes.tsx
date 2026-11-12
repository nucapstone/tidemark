import { clamp, fmt, lerp, range } from '@tidemark/kit/drawing'
import { type PropType, type Ref, type VNode, defineComponent } from 'vue'

import { GOAL, type Gauge, MOST, stepOf } from '../../../lib/shared/comparison/gauges.ts'
import { passNamed }                      from '../../../lib/shared/findings/traces.ts'
import { LOOK, screenedAt }               from '../../shared/drawn.tsx'
import { CountedText, GLIDE, STEPS, cm, placed, tick } from './parts.tsx'

/**
 * The radius every pass's mark is drawn at, scaled by its transform.
 */
const R0 = 3.4
/**
 * The top of the goal's band in a strip of passes, under its labels.
 */
const TOP = 34
/**
 * How many marks a strip's scale keeps room for.
 */
const SLOTS = 9
/**
 * The width of a bin the passes stack in, in pixels.
 */
const BIN = 8

/**
 * Where a value from `lo` to `hi` centimeters stands across `width` pixels,
 * `pad` kept at each end, a value beyond them held at the edge.
 */
const scaleOf = (lo: number, hi: number, width: number, pad: number) => ({
  at: (value: number): number => lerp(pad, width - pad, (clamp(value, lo, hi) - lo) / (hi - lo)),
  hi,
  lo
})

/**
 * The round marks a scale from `lo` to `hi` writes, every 5, 10, 20, 50, or
 * 100 centimeters, as many as `width` holds about 64 pixels apart.
 */
function roundMarks(lo: number, hi: number, width: number): number[] {
  const step = [5, 10, 20, 50, 100].find(each => (hi - lo) / each <= Math.max(2, width / 64)) ?? 100
  return range(Math.ceil(lo / step) * step, hi, step).slice(0, SLOTS)
}

/**
 * Where a strip `strip` pixels tall and `width` wide draws each pass at `one`:
 * the scale, reaching three and a half deviations about the median and
 * always holding the goal, the baseline, each pass stacked in its bin, and
 * the marks' radius.
 */
function passLayout(one: Gauge, width: number, strip: number) {
  const span    = Math.max(12, one.mad * 3.5)
  const scale   = scaleOf(Math.min(-GOAL - 3, one.median - span), Math.max(GOAL + 3, one.median + span), width, 12)
  const base    = strip - 30
  const bins    = new Map<number, number>()
  const stacked = one.traces.map(trace => {
    const bin = Math.round(scale.at(trace.residual) / BIN)
    const at  = bins.get(bin) ?? 0
    bins.set(bin, at + 1)
    return { at, bin }
  })
  const step = Math.min(BIN, (base - TOP) / Math.max(1, ...bins.values()))
  const r    = Math.min(R0, step / 2 - 0.2)
  return { base, laid: stacked.map(({ at, bin }) => ({ x: bin * BIN, y: base - 4 - r - at * step })), mx: scale.at(one.median), r, scale }
}

/**
 * The passes at `one`, one pool of marks as large as the most passes any
 * gauge holds gliding between gauges, each pass a dot in the hue of its own
 * residual's step and each the screen sets aside the screen's cross, the
 * goal a band about zero, the median a line of the ink with its value, and
 * the scale marked at round centimeters, its unit written once at its end. A
 * press on a pass holds it in `pass`.
 */
export const StackedPasses = defineComponent({
  name  : 'StackedPasses',
  props : {
    one   : { required: true, type: Object as PropType<Gauge> },
    pass  : { required: true, type: Object as PropType<Ref<number | null>> },
    strip : { required: true, type: Number },
    width : { required: true, type: Number }
  },
  setup(props) {
    return () => {
      const { one, pass, strip, width } = props
      const { base, laid, mx, r, scale } = passLayout(one, width, strip)
      const count = one.traces.length
      const held  = pass.value === null ? undefined : laid[pass.value]
      const marks = roundMarks(scale.lo, scale.hi, width)
      const right = mx + 112 > width
      const goalX = scale.at(-GOAL) - 6
      return (
        <svg aria-label={`${count} passes, median ${cm(one.median)}`} class='block overflow-visible' height={strip} role='img' width={fmt(width)}>
          <rect class={['pointer-events-none fill-toronto-shown opacity-15', GLIDE]} height={1} style={{ transform: `translate(${fmt(scale.at(-GOAL))}px, ${TOP}px) scale(${fmt(scale.at(GOAL) - scale.at(-GOAL))}, ${fmt(base - TOP)})` }} width={1} />
          <line class={['pointer-events-none stroke-ink stroke-1 opacity-30', GLIDE]} style={placed(scale.at(0), 0)} x1={0} x2={0} y1={TOP} y2={fmt(base)} />
          <g class={[LOOK.label(), GLIDE]} style={placed(goalX > 70 ? goalX : scale.at(-GOAL) + 4, TOP - 6)} text-anchor={goalX > 70 ? 'end' : 'start'}><text>{`±${GOAL} cm goal`}</text></g>
          <line class='stroke-rule stroke-1' x1={0} x2={fmt(width)} y1={fmt(base)} y2={fmt(base)} />
          {Array.from({ length: MOST }, (_, index) => {
            const trace = one.traces[index]
            if (!trace) return <g class={['pointer-events-none opacity-0', GLIDE]} style={placed(mx, base, 0)}><circle class='fill-toronto-shown' r={R0} /></g>
            return (
              <g class={['cursor-pointer delay-swept', GLIDE]} data-part='pass' onClick={() => { pass.value = index }} style={{ ...placed(laid[index]!.x, laid[index]!.y, r / R0), '--tm-share': fmt(index / count) }}>
                {trace.screened
                  ? [<circle class='fill-transparent' r={R0} />, screenedAt([0, 0], R0, { 'vector-effect': 'non-scaling-stroke' })]
                  : <circle class={[STEPS[stepOf(trace.residual)].fill, GLIDE]} r={R0} />}
              </g>
            )
          })}
          <circle class={['pointer-events-none fill-none stroke-ink stroke-2', GLIDE, held ? 'opacity-100' : 'opacity-0']} r={fmt(r + 2)} style={placed(held?.x ?? mx, held?.y ?? base)} />
          <line class={['pointer-events-none stroke-ink stroke-2 delay-midway', GLIDE]} style={placed(mx, 0)} x1={0} x2={0} y1={2} y2={fmt(base)} />
          <g class={['fill-ink font-numerals text-11 tracking-0.1 uppercase tabular-nums delay-midway', GLIDE]} style={placed(right ? mx - 6 : mx + 6, 12)} text-anchor={right ? 'end' : 'start'}>
            <CountedText said={value => `median ${cm(value)}`} value={one.median} />
          </g>
          {Array.from({ length: SLOTS }, (_, index) => {
            const value = marks[index]
            const x     = value === undefined ? width / 2 : scale.at(value)
            const last  = index === marks.length - 1
            return (
              <g class={[LOOK.label(), GLIDE, value === undefined ? 'opacity-0' : 'opacity-100']} style={placed(last ? Math.min(x, width) : x, strip - 8)} text-anchor={last && x > width - 40 ? 'end' : 'middle'}>
                <CountedText said={at => `${tick(Math.round(at))}${last ? ' cm' : ''}`} value={value ?? 0} />
              </g>
            )
          })}
        </svg>
      )
    }
  }
})

/**
 * The fixed foot of the passes' card naming the pass `pass` holds, its day,
 * cycle, pass, and heading in the book serif, its residual in the numerals in
 * the hue of its step, or a quiet note of what a press does.
 */
export const passFoot = (one: Gauge, pass: number | null): VNode => {
  const held = pass === null ? undefined : one.traces[pass]
  return (
    <p class='m-0 flex min-h-24 min-w-0 items-baseline justify-between gap-12'>
      <span class={['truncate font-text text-15/normal', held ? 'text-ink' : 'text-quiet italic']}>
        {held ? `${passNamed(held)}${held.screened ? ', set aside' : ''}` : 'Each mark is one pass'}
      </span>
      {held && <span class={['shrink-0 font-numerals text-13 tabular-nums', STEPS[stepOf(held.residual)].text]}>{cm(held.residual)}</span>}
    </p>
  )
}
