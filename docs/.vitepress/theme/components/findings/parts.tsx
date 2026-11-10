import { type Named }   from '@tidemark/kit/chrome'
import { Grip }         from '@tidemark/kit/controls'
import * as svg         from '@tidemark/kit/drawing'
import { least, ticks } from 'd3-array'
import { tv }           from 'tailwind-variants/lite'
import { type ComputedRef, type Ref, type VNode, ref } from 'vue'

import { centimeters, figure } from '../../../lib/shared/common/lengths.ts'
import * as found               from '../../../lib/shared/findings/traces.ts'
import { LOOK, inDrawing }      from '../../shared/drawn.tsx'

/**
 * What a scrubbed plot reads: the marks it draws, each under the index of
 * the item it stands for, the words a screen reader names the plot and each
 * item by, and what a pointer reaching an item and leaving the plot do.
 */
interface Scrubbing {
  hold      : (index: number) => void
  label     : string
  marks     : ComputedRef<readonly (readonly [number, svg.Point])[]>
  release   : () => void
  valueText : (index: number) => string
}

/**
 * The parts the findings figures share, each pass drawn in the hue of the way
 * the satellite flew, Toronto northbound and Ube southbound, the gauge's level
 * a ring in the ink, the offset a dashed Apricot line, and the median anchor
 * offset a dotted line in the quiet ink. A gauge past the crossing figure's
 * reach is a hollow mark at its edge, and the pass a reader picks is ringed in
 * the ink. The trace of one pass sets its caption flush with its rows, its
 * values flush right on tabular numerals, and its result under a heavier rule
 * in a heavier weight.
 */
export const PARTS = tv({
  slots: {
    base     : 'grid gap-14',
    controls : 'flex flex-wrap items-center justify-between gap-x-14 gap-y-8',
    corner   : 'fill-ink font-numerals text-11',
    dotted   : 'pen-muted-shown stroke-1 dash-dotted',
    grid     : 'pen-grid',
    guide    : 'pen-ink stroke-1 dash-guide',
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
    plot     : 'cursor-crosshair outline-none focus-visible:focus-ring',
    readout  : 'm-0 min-h-40 text-13/1.5 text-pretty text-quiet tabular-nums',
    receipt  : 'm-0 text-13/1.5 text-ink',
    result   : 'border-t-2 border-t-ink font-600',
    said     : 'caption-top text-left caps text-quiet',
    value    : 'text-right whitespace-nowrap tabular-nums',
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
 * One pass's mark at `value` on a plot, a point at `at` across with a bar of
 * the height's own uncertainty, both in the hue of the way the satellite
 * flew, a square where the gauge is an anchor, and a ring where the pass is
 * `picked`. A plot holding its values inside a reach draws them through a `y`
 * that clips them.
 */
export function passMark(
  trace   : found.Trace,
  value   : number,
  at      : number,
  y       : (value: number) => number,
  { picked = false, square = false } = {}
): VNode[] {
  const heading = HEADED[found.headingOf(trace)]
  const middle  = [at, y(value)] as const
  return [
    <path class={heading.bar} d={svg.plumb(at, y(value - trace.uncertainty), y(value + trace.uncertainty))} />,
    pointAt(heading.point, middle, square),
    ...picked ? [<circle class={PARTS.picked()} cx={svg.fmt(at)} cy={svg.fmt(middle[1])} r={5} />] : []
  ]
}

/**
 * A pass's point at `middle` in the class `point`, a square where the gauge is
 * an anchor and a dot elsewhere.
 */
export const pointAt = (point: string, [x, y]: svg.Point, square: boolean): VNode => square
  ? <rect class={point} height={5} width={5} x={svg.fmt(x - 2.5)} y={svg.fmt(y - 2.5)} />
  : <circle class={point} cx={svg.fmt(x)} cy={svg.fmt(y)} r={2.5} />

/**
 * A plot a reader scrubs through a run of items, the item whose mark lies
 * nearest the pointer anywhere in the plot reached as the pointer moves and
 * picked on a press, a drag across the plot moving the pick with it, and the
 * arrow keys stepping the pick from item to item while the plot holds the
 * focus. The plot is the grip's slider and its track at once, so the whole
 * drawing is the target a finger or a mouse reaches for.
 *
 * Args:
 *   at        : The index of the item picked, which the grip writes back.
 *   scrubbing : What the plot draws and does.
 */
export class Scrub {
  readonly drawing = ref<SVGSVGElement>()
  readonly grip    : Grip

  readonly #scrubbing : Scrubbing

  constructor(at: Ref<number>, scrubbing: Scrubbing) {
    this.#scrubbing = scrubbing
    this.grip       = new Grip(at, {
      fromPointer : event => this.#nearest(event) ?? at.value,
      label       : scrubbing.label,
      get max() { return Math.max(0, ...scrubbing.marks.value.map(([index]) => index)) },
      min         : 0,
      pans        : true,
      step        : 1,
      valueText   : scrubbing.valueText
    })
  }

  /**
   * What the plot's drawing takes, the slider's attributes and the track's
   * handlers beside a reach of the item nearest the pointer as it moves.
   */
  get plot(): Record<string, unknown> {
    const [slider, track] = [this.grip.slider, this.grip.track]
    return {
      ...slider,
      ...track,
      class          : PARTS.plot(),
      onPointerleave : this.#scrubbing.release,
      onPointermove  : (event: PointerEvent) => {
        track.onPointermove(event)
        const index = this.#nearest(event)
        if (index !== undefined) this.#scrubbing.hold(index)
      },
      ref : (element: Element | null) => {
        slider.ref.value   = element as HTMLElement | null ?? undefined
        this.drawing.value = element as SVGSVGElement | null ?? undefined
      }
    }
  }

  #nearest(event: PointerEvent): number | undefined {
    const pointer = inDrawing(this.drawing.value, event)
    return least(this.#scrubbing.marks.value, ([, point]) => svg.distance(point, pointer))?.[0]
  }
}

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
 * apart from the rest, each value set at the plot's left edge in centimeters
 * with the minus sign.
 */
export const gridded = (grid: readonly number[], y: (value: number) => number, left: number, right: number): VNode[] =>
  grid.flatMap(value => [
    <path class={value === 0 ? PARTS.zero() : PARTS.grid()} d={svg.level(y(value), left, right)} />,
    <text class={LOOK.label()} text-anchor='end' x={left - 6} y={svg.fmt(y(value) + 4)}>{figure(value, { trimmed: true })}</text>
  ])

/**
 * A mark of a figure drawn small for its key.
 */
export const sketched = (drawing: VNode[]): VNode => (
  <span class='tm-mark-key-mark'><svg aria-hidden='true' viewBox='0 0 20 20'>{drawing}</svg></span>
)

/**
 * The key's entry for the dotted line at the median anchor offset.
 */
export const anchorOffsetKey = (): Named => ({
  mark : sketched([<path class={PARTS.dotted()} d={svg.level(10, 2, 18)} />]),
  name : `The median anchor offset, ${centimeters(found.ANCHOR_OFFSET, { signed: true })}`
})
