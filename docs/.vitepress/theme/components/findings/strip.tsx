import { fmt }             from '@tidemark/kit/drawing'
import { leastIndex }      from 'd3-array'
import type { Ref, VNode } from 'vue'

import type * as found         from '../../../lib/shared/findings/traces.ts'
import { MOVE, alongTime, at } from './figure.tsx'
import * as marks              from './marks.tsx'

/**
 * Labels each year along a strip at its first day, leaving out a year
 * standing nearer than 36 px to the next.
 */
const yearsOn = (
  first : number,
  last  : number,
  x     : (time: number) => number,
  left  : number,
  y     : number
): VNode[] => {
  const opens = new Date(first).getUTCFullYear()
  const years = Array.from(
    { length: new Date(last).getUTCFullYear() - opens + 1 },
    (_, place) => opens + place
  )
  const xs    = years.map(year => Math.max(left, x(Date.UTC(year, 0, 1)) + 3))
  return years.flatMap((year, place) => (xs[place + 1] ?? Infinity) - xs[place]! < 36
    ? []
    : [
      <text class='fill-quiet font-numerals text-11 caps tabular-nums' x={fmt(xs[place]!)} y={y}>
        {String(year)}
      </text>
    ])
}

/**
 * Draws the whole span of a gauge's passes as a strip `width` wide, a tick
 * per pass in the hue of the way the satellite flew it and a window over the
 * span `window` holds, a press anywhere on it picking the pass nearest.
 *
 * Args:
 *   passes : The gauge's passes, oldest first.
 *   index  : The place of the pass shown among `passes`, which a press sets.
 *   width  : The strip's width, in pixels, at 40 px tall.
 *   window : The first and last instant the window covers, in milliseconds.
 *   label  : The strip's accessible name.
 */
export function spanStrip(
  passes : readonly found.Trace[],
  index  : Ref<number>,
  width  : number,
  window : readonly [number, number],
  label  : string
): VNode {
  const times = passes.map(trace => Date.parse(trace.time))
  const [first, last] = [times[0]!, times.at(-1)!]
  const [left, right] = [4, width - 4]
  const x = alongTime(first, last, left, right)
  const [start, end] = [x(Math.max(first, window[0])), x(Math.min(last, window[1]))]
  const press = (event: PointerEvent): void => {
    const box = (event.currentTarget as SVGElement).getBoundingClientRect()
    const want = first + (event.clientX - box.left) / (box.width || 1) * (last - first)
    index.value = leastIndex(times, time => Math.abs(time - want))!
  }
  return (
    <svg aria-label={label} class='block h-auto w-full cursor-pointer select-none' role='group'
      viewBox={`0 0 ${width} 40`} onPointerdown={press}>
      <path class='pen-ink stroke-1' d={`M${left},22 H${right}`} opacity={0.3} />
      {times.map((time, place) => (
        <path class={[marks.HUES[marks.flownOf(passes[place]!)].line, 'stroke-1']}
          d={`M${fmt(x(time))},14 V22`} opacity={0.7} />
      ))}
      <rect class={['veil-ink/6 stroke-ink stroke-1.25', MOVE]} height={22} rx={3}
        style={{ transform: at(start - 2, 4) }} width={fmt(Math.max(6, end - start + 4))} />
      {yearsOn(first, last, x, left, 37)}
    </svg>
  )
}
