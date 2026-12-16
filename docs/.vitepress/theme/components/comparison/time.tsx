import { markKey }                              from '@tidemark/kit/chrome'
import { type Point, fmt, lerp, polygon, trail } from '@tidemark/kit/drawing'
import { type Ref, type VNode }                from 'vue'

import { type Target, neededAt }          from '../../../lib/shared/comparison/passes.ts'
import { sketched }                      from '../../shared/drawn.tsx'
import { GROWS, MARKS, logAt, logMarks } from './marks.ts'
import { partOf }                        from './parts.tsx'

/**
 * The shortest height the time-order card draws its funnel at where it fills
 * the height of the cards beside it, in pixels.
 */
const FILLED = 360

/**
 * The key to the time order: the median, its interval, the goal, and the pass
 * its column counts.
 */
const timeKey = (goal: number): VNode => markKey('static flex-row', [
  { mark: sketched([<path class={[MARKS.line(), 'fill-none']} d='M2 13 C7 13 9 7 18 7' />]), name: 'Median after each pass' },
  { mark: sketched([<rect class={MARKS.band()} height={10} width={16} x={2} y={5} />]), name: '95% interval' },
  { mark: sketched([<rect class={MARKS.goal()} height={10} width={16} x={2} y={5} />]), name: `±${goal} cm of the final median` },
  { mark: sketched([<circle class={MARKS.knob()} cx={10} cy={10} r={5} />]), name: 'Holds inside from here' }
])

/**
 * The room a funnel keeps at its left, right, top, and bottom, in pixels,
 * where its column runs wide and where it runs narrow.
 */
const ROOM = {
  narrow : { bottom: 36, left: 34, right: 10, top: 12 },
  wide   : { bottom: 36, left: 44, right: 16, top: 12 }
} as const

/**
 * The span about a target's final median a funnel reaches, low and high in
 * centimeters: every median and every interval, and the goal, with 2
 * centimeters to spare either side.
 */
function spanOf(target: Target, goal: number): readonly [number, number] {
  const values = target.steps.flatMap(step => step.bounded ? [step.estimate, step.low, step.high] : [step.estimate])
  return [
    Math.min(target.final - goal, ...values) - target.final - 2,
    Math.max(target.final + goal, ...values) - target.final + 2
  ]
}

/**
 * The marks a funnel's scale writes about the final median, every 5
 * centimeters, or every 10 where 5 would crowd it.
 */
function marksOf([low, high]: readonly [number, number], narrow: boolean): number[] {
  const step = (high - low) / 5 > (narrow ? 6 : 8) ? 10 : 5
  const out: number[] = []
  for (let at = Math.ceil(low / step) * step; at <= high; at += step) out.push(at)
  return out
}

/**
 * The picked target's median after each pass in time order, `width` by
 * `height` pixels, on a log axis of passes: its 95% interval as a band from
 * the sixth pass, the goal as a band about the final median, the scale fitted
 * to the curve and the goal, and a mark at the pass its column counts.
 */
function timeOf(target: Target, look: { goal: number, height: number, narrow: boolean, width: number }): VNode {
  const { goal, height, narrow, width } = look
  const { bottom, left, right, top } = ROOM[narrow ? 'narrow' : 'wide']
  const span   = spanOf(target, goal)
  const x      = (passes: number): number => logAt(passes, left, width - right, target.at)
  const y      = (value: number): number => lerp(top, height - bottom, (target.final + span[1] - value) / (span[1] - span[0]))
  const bound  = target.steps.filter(step => step.bounded)
  const needed = neededAt(target, goal)
  const knob   = needed === null ? undefined : target.steps[needed - 1]
  const goalAt = y(target.final + goal)
  return (
    <svg aria-label={`${target.label}: median and 95% interval after each pass`} class='block overflow-visible' data-part='time' height={fmt(height)} role='img' width={fmt(width)}>
      <rect class={[MARKS.goal(), GROWS]} height={fmt(y(target.final - goal) - goalAt)} width={fmt(width - left - right)} x={left} y={fmt(goalAt)} />
      {marksOf(span, narrow).map(each => (
        <g>
          <line class={MARKS.grid()} x1={left} x2={fmt(width - right)} y1={fmt(y(target.final + each))} y2={fmt(y(target.final + each))} />
          <text class={MARKS.ticker()} dominant-baseline='middle' text-anchor='end' x={left - 6} y={fmt(y(target.final + each))}>
            {each === 0 ? 'final' : each > 0 ? `+${each}` : `−${-each}`}
          </text>
        </g>
      ))}
      {logMarks(narrow, target.at).map(passes => <text class={MARKS.ticker()} text-anchor='middle' x={fmt(x(passes))} y={height - 20}>{passes}</text>)}
      <text class={MARKS.ticker()} text-anchor='end' x={fmt(width - right)} y={height - 2}>passes</text>
      {bound.length > 1 && <path class={MARKS.band()} d={polygon([
        ...bound.map((step): Point => [x(step.n), y(step.high)]),
        ...bound.map((step): Point => [x(step.n), y(step.low)]).toReversed()
      ])} />}
      <path class={[MARKS.line(), 'fill-none']} d={trail(target.steps.map((step): Point => [x(step.n), y(step.estimate)]))} stroke-linejoin='round' />
      {knob && needed !== null && (
        <g data-part='knob'>
          <line class={MARKS.needed()} x1={fmt(x(needed))} x2={fmt(x(needed))} y1={top} y2={height - bottom} />
          <circle class={MARKS.knob()} cx={fmt(x(needed))} cy={fmt(y(knob.estimate))} r={6} />
        </g>
      )}
    </svg>
  )
}

/**
 * The time-order card: the funnel of `target` at `goal`, `width` pixels across.
 * Where the card is `wide` it fills the `fill` element's measured `height`,
 * at least as tall as `FILLED`; otherwise it draws at a height of its own.
 */
export function timeCard(target: Target, look: { fill: Ref<HTMLElement | undefined>, goal: number, height: number, narrow: boolean, wide: boolean, width: number }): VNode {
  const { fill, goal, height, narrow, wide, width } = look
  return partOf('Time order', `${target.at} passes`, (
    <div class={wide ? 'relative' : undefined} ref={fill} style={wide ? { minHeight: `${FILLED}px` } : undefined}>
      <div class={wide ? 'absolute top-0 left-0' : undefined}>
        {timeOf(target, { goal, height: wide ? Math.max(FILLED, Math.round(height)) : narrow ? 220 : 300, narrow, width })}
      </div>
    </div>
  ), timeKey(goal), false, wide)
}
