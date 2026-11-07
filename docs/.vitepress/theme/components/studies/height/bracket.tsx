import * as svg from '@tidemark/kit/drawing'
import { type VNode } from 'vue'

/**
 * A dimension line from `from` down to `to` at `x`, with a short bar at each
 * end and its size in millimeters to its right, so how far apart two levels
 * stand reads off the drawing itself.
 */
export const bracket = (x: number, from: number, to: number, words: string): VNode => {
  const [top, low] = [Math.min(from, to), Math.max(from, to)]
  return (
    <g class='pointer-events-none'>
      <path class='pen-ube-shown stroke-1.5' d={`${svg.plumb(x, top, low)} M${x - 5} ${top} H${x + 5} M${x - 5} ${low} H${x + 5}`} />
      <text
        class='fill-ink font-numerals text-13 font-600 tabular-nums uppercase tracking-0.1'
        dy='0.35em'
        x={x + 10}
        y={(top + low) / 2}
      >{words}</text>
    </g>
  )
}
