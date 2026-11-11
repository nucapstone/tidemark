import { clamp, fmt } from '@tidemark/kit/drawing'
import { type VNode } from 'vue'

import { FAR, GOAL, LOW_TO_HIGH, REACH, RUNS, type Step, stepOf } from '../../../lib/shared/comparison/gauges.ts'
import { LOOK }                                        from '../../shared/drawn.tsx'
import type { Take }                                   from './picked.ts'
import { Counted, GLIDE, STEPS, cm, placed, tick } from './parts.tsx'

/**
 * The height of the columns' field, and the room under it for the runs.
 */
const FIELD = 132
const UNDER = 36
/**
 * The room the scale's words take at the field's start, in pixels.
 */
const GUTTER = 60
/**
 * About how wide a character of a run's label runs, in pixels.
 */
const CHAR = 7.4
/**
 * The width of the readout riding over the gauge shown, in pixels.
 */
const RIDER = 196

/**
 * The words naming a run of `n` gauges in `step`, its medians below zero
 * where `negative` holds.
 */
function runSaid(n: number, step: Step, negative: boolean): string {
  const sign = negative ? '−' : '+'
  if (step === 'within') return `${n} within ±${GOAL}`
  if (step === 'near') return `${n} at ${sign}${GOAL} to ${sign}${FAR}`
  return `${n} ${negative ? 'below' : 'above'} ${sign}${FAR}`
}

/**
 * Each column's pitch across `full` pixels, and the middle of the column at
 * `at`.
 */
const columnsAt = (full: number) => {
  const pitch = (full - GUTTER) / LOW_TO_HIGH.length
  return { mid: (at: number) => GUTTER + pitch * (at + 0.5), pitch }
}

/**
 * Every gauge a column from zero across `full` pixels, lowest median to
 * highest, in the hue of its step, the goal a band across them and twice the
 * goal a dashed rule either side, a column past the reach broken at its end,
 * and under them each run of one step ruled in its hue and labeled with its
 * count, so the chart is its own key. One outline glides to the column of the
 * gauge shown, and a press on a column picks its gauge.
 */
export function columnsOf(take: Take, full: number): VNode {
  const { mid, pitch } = columnsAt(full)
  const k    = (FIELD / 2 - 6) / REACH
  const zero = FIELD / 2
  const y    = (value: number): number => zero - clamp(value, -REACH, REACH) * k
  const bar  = Math.max(5, Math.min(18, pitch * 0.62))
  const one  = take.picked.gauge.value
  const top  = Math.min(y(one.median), zero) - 5
  return (
    <svg aria-label='Every gauge by its median residual, lowest to highest' class='block' height={FIELD + UNDER} role='group' width={fmt(full)}>
      <rect class='pointer-events-none fill-toronto-shown opacity-15' height={fmt(y(-GOAL) - y(GOAL))} width={fmt(full - GUTTER)} x={GUTTER} y={fmt(y(GOAL))} />
      {[FAR, -FAR].map(value => <line class='pointer-events-none stroke-rule stroke-1' stroke-dasharray='2 3' x1={GUTTER} x2={fmt(full)} y1={fmt(y(value))} y2={fmt(y(value))} />)}
      <line class='pointer-events-none stroke-ink stroke-1 opacity-40' x1={GUTTER} x2={fmt(full)} y1={zero} y2={zero} />
      {[REACH, FAR, 0, -FAR, -REACH].map(value => (
        <text class={LOOK.label()} dominant-baseline='middle' text-anchor='end' x={GUTTER - 8} y={fmt(y(value))}>{value === REACH ? `${tick(value)} cm` : tick(value)}</text>
      ))}
      {LOW_TO_HIGH.map((each, at) => {
        const tip = y(each.median)
        const x   = mid(at)
        return (
          <g class='cursor-pointer' data-station={each.station} {...take.picked.pressing(each)}>
            <rect class='fill-transparent' height={FIELD} width={fmt(pitch)} x={fmt(x - pitch / 2)} y={0} />
            <rect class={STEPS[stepOf(each.median)].fill} data-part='column' height={fmt(Math.max(1.5, Math.abs(tip - zero)))} rx={1.5} width={fmt(bar)} x={fmt(x - bar / 2)} y={fmt(Math.min(tip, zero))} />
            {Math.abs(each.median) > REACH && [8, 14].map(back => <line class='stroke-raised stroke-2' x1={fmt(x - bar / 2 - 1)} x2={fmt(x + bar / 2 + 1)} y1={fmt(tip - back + 2)} y2={fmt(tip - back - 2)} />)}
          </g>
        )
      })}
      <rect class={['pointer-events-none fill-none stroke-ink stroke-1.5', GLIDE]} height={fmt(Math.abs(Math.max(y(one.median), zero) - top) + 5)} rx={3} style={placed(mid(LOW_TO_HIGH.indexOf(one)) - bar / 2 - 4, top)} width={fmt(bar + 8)} />
      {RUNS.map(run => {
        const x0    = mid(run.from) - pitch / 2 + 2
        const x1    = mid(run.from + run.n - 1) + pitch / 2 - 2
        const words = runSaid(run.n, run.step, run.negative)
        return (
          <g data-part='run'>
            <rect class={STEPS[run.step].fill} height={3} rx={1.5} width={fmt(x1 - x0)} x={fmt(x0)} y={FIELD + 6} />
            <text class={LOOK.label()} text-anchor='middle' x={fmt((x0 + x1) / 2)} y={FIELD + 26}>{words.length * CHAR < run.n * pitch - 4 ? words : String(run.n)}</text>
          </g>
        )
      })}
    </svg>
  )
}

/**
 * The readout riding over the column of the gauge shown, across `full`
 * pixels: its name in the book serif over its median in the display serif, in
 * the words' hue of its step, gliding along and held inside the ends.
 */
export function riderOf(take: Take, full: number): VNode {
  const one  = take.picked.gauge.value
  const x    = columnsAt(full).mid(LOW_TO_HIGH.indexOf(one))
  const left = Math.max(0, Math.min(full - RIDER, x - RIDER / 2))
  return (
    <div class='relative h-72'>
      <div class='absolute top-0 left-0 grid justify-items-center duration-settle ease-glide motion-safe:transition-transform' style={{ transform: `translateX(${fmt(left)}px)`, width: `${RIDER}px` }}>
        <span class='block max-w-full truncate font-text text-15/normal text-ink'>{one.label}</span>
        <Counted class={['font-title text-32/normal duration-settle ease-glide motion-safe:transition-colors', STEPS[stepOf(one.median)].text]} said={value => cm(value)} value={one.median} />
      </div>
    </div>
  )
}
