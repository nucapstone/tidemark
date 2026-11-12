import { Grip }  from '@tidemark/kit/controls'
import * as svg  from '@tidemark/kit/drawing'
import { least } from 'd3-array'
import { tv }    from 'tailwind-variants/lite'
import { type ComputedRef, type Ref, type VNode, ref } from 'vue'

import { figure }          from '../../../lib/shared/common/lengths.ts'
import { LOOK, inDrawing } from '../../shared/drawn.tsx'

/**
 * What a scrubbed plot reads: the marks it draws, each under the index of
 * the item it stands for, the words a screen reader names the plot and each
 * item by, what a pointer reaching an item and leaving the plot do, and
 * whether the pointer reaches the mark nearest it `across` the plot alone,
 * wherever it stands up or down.
 */
interface Scrubbing {
  hold      : (index: number) => void
  label     : string
  marks     : ComputedRef<readonly (readonly [number, svg.Point])[]>
  across?   : boolean
  release   : () => void
  valueText : (index: number) => string
}

/**
 * The parts the spread figure draws, each bin with the correction applied in
 * Celadon, a middle tone on the light scheme and a bright one on the dark,
 * each bin with it left out in Apricot, the spread of every good sample
 * pooled a dotted line in the muted hue, and the bin a reader picks ringed in
 * the ink. The zero line stands apart from the other gridlines, a dashed guide
 * runs down the plot through the bin the pointer reaches, and each panel's
 * heading sets in small capitals.
 */
export const PARTS = tv({
  slots: {
    base       : 'grid gap-14',
    controls   : 'flex flex-wrap items-center justify-between gap-x-14 gap-y-8',
    dotted     : 'pen-muted-shown stroke-1 dash-dotted',
    grid       : 'pen-grid',
    guide      : 'pen-ink stroke-1 dash-guide',
    heading    : 'fill-quiet caps',
    key        : 'static flex-row',
    leftOut    : 'fill-apricot-shown',
    leftOutBar : 'pen-apricot-shown stroke-1',
    leftOutRun : 'pen-apricot-shown stroke-1 dash-guide',
    north      : 'fill-celadon-mid dark:fill-celadon',
    northBar   : 'pen-celadon-mid stroke-1 dark:pen-celadon',
    northRun   : 'pen-celadon-mid stroke-1 dash-guide dark:pen-celadon',
    panels     : 'grid gap-14',
    picked     : 'pen-ink stroke-2',
    plot       : 'cursor-crosshair outline-none focus-visible:focus-ring',
    readout    : 'm-0 min-h-40 text-13/1.5 text-pretty text-quiet tabular-nums',
    zero       : 'pen-quiet stroke-1'
  }
})()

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
      min       : 0,
      pans      : true,
      step      : 1,
      valueText : scrubbing.valueText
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
    return least(this.#scrubbing.marks.value, ([, point]) =>
      this.#scrubbing.across ? Math.abs(point[0] - pointer[0]) : svg.distance(point, pointer))?.[0]
  }

  /**
   * Finds the mark the plot draws for the item at `index`, the element
   * carrying that index as its `data-index`, for a card to open beside.
   */
  markOf(index: number): SVGElement | undefined {
    return this.drawing.value?.querySelector<SVGElement>(`[data-index="${index}"]`) ?? undefined
  }
}

/**
 * The gridlines across a plot from `left` to `right` pixels, the zero line
 * apart from the rest, each value set at the plot's left edge in centimeters
 * with the minus sign.
 */
export const gridded = (
  grid  : readonly number[],
  y     : (value: number) => number,
  left  : number,
  right : number
): VNode[] =>
  grid.flatMap(value => [
    <path class={value === 0 ? PARTS.zero() : PARTS.grid()} d={svg.level(y(value), left, right)} />,
    <text class={LOOK.label()} text-anchor='end' x={left - 6} y={svg.fmt(y(value) + 4)}>
      {figure(value, { trimmed: true })}
    </text>
  ])

/**
 * A chart's `title`, centered over its plot from `left` to `right` pixels.
 */
export const titled = (title: string, left: number, right: number): VNode => (
  <text class={PARTS.heading()} data-part='title' text-anchor='middle' x={svg.fmt((left + right) / 2)} y={14}>
    {title}
  </text>
)

/**
 * A mark of a figure drawn small for its key.
 */
export const sketched = (drawing: VNode[]): VNode => (
  <span class='tm-mark-key-mark'><svg aria-hidden='true' viewBox='0 0 20 20'>{drawing}</svg></span>
)
