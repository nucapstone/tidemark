import { type Named } from '@tidemark/kit/chrome'
import * as svg       from '@tidemark/kit/drawing'
import { ticks }      from 'd3-array'
import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import * as found from '../../../lib/shared/findings/traces.ts'
import { LOOK }   from '../../shared/drawn.tsx'

/**
 * The parts the findings figures share, each pass drawn in the hue of the way
 * the satellite flew, Toronto northbound and Ube southbound, the gauge's level
 * a ring in the ink, the offset a dashed Apricot line, and the SWOT bias the
 * anchors show a dotted line in the quiet ink. A gauge past the crossing
 * figure's reach is a hollow mark at its edge, and the pass a reader picks is
 * ringed in the ink.
 */
export const PARTS = tv({
  slots: {
    base     : 'grid gap-14',
    bias     : 'pen-muted-shown stroke-1 dash-dotted',
    controls : 'flex flex-wrap items-center justify-between gap-x-14 gap-y-8',
    corner   : 'fill-ink font-numerals text-11',
    grid     : 'pen-grid',
    heading  : 'fill-quiet caps',
    key      : 'static flex-row',
    leftOut  : 'fill-apricot-shown',
    level    : 'fill-raised stroke-ink stroke-1',
    north    : 'fill-toronto-shown',
    northBar : 'pen-toronto-shown stroke-1',
    northRun : 'pen-toronto-shown stroke-1 dash-guide',
    offset   : 'pen-apricot-shown stroke-1 dash-guide',
    panels   : 'grid grid-cols-2 gap-14 @max-600:grid-cols-1',
    picked   : 'pen-ink stroke-2',
    receipt  : 'm-0 text-13/1.5 text-ink',
    south    : 'fill-ube-shown',
    southBar : 'pen-ube-shown stroke-1',
    southRun : 'pen-ube-shown stroke-1 dash-guide',
    strip    : 'veil-apricot-shown/16',
    zero     : 'pen-quiet stroke-1'
  }
})()

/**
 * The parts each heading takes, its point, its bar, and its median's line.
 */
export const HEADED = {
  north : { bar: PARTS.northBar(), point: PARTS.north(), run: PARTS.northRun() },
  south : { bar: PARTS.southBar(), point: PARTS.south(), run: PARTS.southRun() }
} as const

/**
 * The scale placing a run of values down a plot `from` to `to` pixels down,
 * reaching every value with an eighth of the range spare either side, beside
 * about six gridlines on a round step.
 */
export function scaled(values: readonly number[], from: number, to: number): { grid: number[], y: (value: number) => number } {
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const pad      = (high - low) / 8 || 5
  const [lo, hi] = [low - pad, high + pad]
  return { grid: ticks(lo, hi, 6), y: value => svg.lerp(to, from, (value - lo) / (hi - lo)) }
}

/**
 * The gridlines across a plot from `left` to `right` pixels, the zero line
 * apart from the rest, each value set at the plot's left edge.
 */
export const gridded = (grid: readonly number[], y: (value: number) => number, left: number, right: number): VNode[] =>
  grid.flatMap(value => [
    <path class={value === 0 ? PARTS.zero() : PARTS.grid()} d={svg.level(y(value), left, right)} />,
    <text class={LOOK.label()} text-anchor='end' x={left - 6} y={svg.fmt(y(value) + 4)}>{String(value)}</text>
  ])

/**
 * A mark of a figure drawn small for its key.
 */
export const sketched = (drawing: VNode[]): VNode => (
  <span class='tm-mark-key-mark'><svg aria-hidden='true' viewBox='0 0 20 20'>{drawing}</svg></span>
)

/**
 * The key's entry for the dotted line at the SWOT bias the anchors show.
 */
export const biased = (): Named => ({
  mark : sketched([<path class={PARTS.bias()} d={svg.level(10, 2, 18)} />]),
  name : `The SWOT bias at the anchors, ${found.signed(found.BIAS)}`
})
