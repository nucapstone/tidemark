import type { Card, Named, Reach } from '@tidemark/kit/chrome'
import { Grip }         from '@tidemark/kit/controls'
import * as svg         from '@tidemark/kit/drawing'
import { least, ticks } from 'd3-array'
import { tv }           from 'tailwind-variants/lite'
import { type ComputedRef, type Ref, type VNode, ref } from 'vue'

import { centimeters, figure } from '../../../lib/shared/common/lengths.ts'
import * as found               from '../../../lib/shared/findings/traces.ts'
import { LOOK, inDrawing }      from '../../shared/drawn.tsx'
import * as residuals           from '../residuals/parts.ts'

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
 * The parts the findings figures share, each pass drawn in the hue of the way
 * the satellite flew, Celadon northbound and October southbound, each a middle
 * tone on the light scheme and a bright one on the dark, the gauge's level a
 * ring in the ink, the offset a dashed line in the ink, and the median anchor
 * offset a dotted line in the quiet ink. A pass the screen sets aside takes
 * the residuals figure's hollow mark in place of its point. A gauge past the
 * crossing figure's reach is a hollow mark at its edge, and the pass a reader
 * picks is ringed in the ink. The trace of one pass sets its caption flush with its rows, its
 * values flush right on tabular numerals, and its result under a heavier rule
 * in a heavier weight. The card a reached mark opens reads like the figure's
 * key, each row a mark beside its name and its value, and a quiet line runs
 * down the plot through the mark the pointer reaches.
 */
export const PARTS = tv({
  slots: {
    base     : 'grid gap-14',
    card     : 'pointer-events-none w-station-card',
    controls : 'flex flex-wrap items-center justify-between gap-x-14 gap-y-8',
    corner   : 'fill-ink font-numerals text-11',
    cursor   : 'pointer-events-none pen-quiet stroke-1',
    dotted   : 'pen-muted-shown stroke-1 dash-dotted',
    fact     : 'caps text-quiet',
    facts    : 'm-0 grid grid-cols-cabinet items-center gap-x-8 gap-y-2.4 px-12.8 py-9.6 text-11.52',
    grid     : 'pen-grid',
    guide    : 'pen-ink stroke-1 dash-guide',
    heading  : 'fill-quiet caps',
    key      : 'static flex-row',
    leftOut  : 'fill-apricot-shown',
    leftOutBar : 'pen-apricot-shown stroke-1',
    leftOutRun : 'pen-apricot-shown stroke-1 dash-guide',
    level    : 'fill-raised stroke-ink stroke-1',
    north    : 'fill-celadon-mid dark:fill-celadon',
    northBar : 'pen-celadon-mid stroke-1 dark:pen-celadon',
    northRun : 'pen-celadon-mid stroke-1 dash-guide dark:pen-celadon',
    offset   : 'pen-ink stroke-1 dash-guide',
    panels   : 'grid gap-14',
    passed   : 'tm-card-band block px-12.8 pt-8 pb-6.4 font-title text-15.2 text-ink',
    picked   : 'pen-ink stroke-2',
    plot     : 'cursor-crosshair outline-none focus-visible:focus-ring',
    readout  : 'm-0 min-h-40 text-13/1.5 text-pretty text-quiet tabular-nums',
    receipt  : 'm-0 text-13/1.5 text-ink',
    result   : 'border-t-2 border-t-ink font-600',
    row      : 'col-span-3 grid grid-cols-subgrid items-center',
    said     : 'caption-top text-left caps text-quiet',
    value    : 'text-right whitespace-nowrap tabular-nums',
    south    : 'fill-october dark:fill-october-lift',
    southBar : 'pen-october stroke-1 dark:pen-october-lift',
    southRun : 'pen-october stroke-1 dash-guide dark:pen-october-lift',
    strip    : 'veil-apricot-shown/16',
    valued   : 'm-0 text-right font-numerals text-ink tabular-nums',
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
 * The class of a pass's point, the residuals figure's hollow mark where the
 * screen sets the pass aside and the hue of the way the satellite flew
 * elsewhere.
 */
export const pointOf = (trace: Pick<found.Trace, 'northbound' | 'screened'>): string =>
  trace.screened ? residuals.PARTS.hollow() : HEADED[found.headingOf(trace)].point

/**
 * One pass's mark at `value` on a plot, a point at `at` across with a bar of
 * the height's own uncertainty, both in the hue of the way the satellite
 * flew, the point hollow where the screen sets the pass aside, a square where
 * the gauge is an anchor, and a ring where the pass is `picked`. A plot
 * holding its values inside a reach draws them through a `y` that clips them.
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
    pointAt(pointOf(trace), middle, square),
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
 * What a scrub takes so the item the pointer reaches is held in `reach` and
 * opens `card` beside its mark in the plot `scrub` names, both letting go a
 * beat after the pointer leaves the plot.
 */
export const carding = <T,>(reach: Reach<number>, card: Card<T>, items: () => readonly T[], scrub: () => Scrub) => ({
  hold: (index: number) => {
    reach.hold(index)
    card.open(items()[index]!, scrub().markOf(index))
  },
  release: () => {
    reach.release()
    card.release()
  }
})

/**
 * One row of a card read like a figure's key, the mark the figure draws beside
 * its name and its value.
 */
export type Row = readonly [mark: VNode, fact: string, value: string]

/**
 * The card a mark opens, `title` over a column read like the figure's key,
 * each of the `rows` a mark beside its name and its value.
 */
export const legendCard = <T,>(title: string, rows: readonly Row[], card: Card<T>): VNode => (
  <div {...card.seated} class={PARTS.card()} data-part='card'>
    <span class={PARTS.passed()}>{title}</span>
    <div class={PARTS.facts()} role='list'>
      {rows.map(([mark, fact, value]) => (
        <div class={PARTS.row()} role='listitem'>{mark}<span class={PARTS.fact()}>{fact}</span><span class={PARTS.valued()}>{value}</span></div>
      ))}
    </div>
  </div>
)

/**
 * The line down a plot from `top` to `bottom` pixels at `at`, the place of
 * the mark a reader's pointer reaches.
 */
export const hairline = (at: number, top: number, bottom: number): VNode => (
  <path class={PARTS.cursor()} d={svg.plumb(at, top, bottom)} data-part='cursor' />
)

/**
 * A line in the class `style` drawn small for a key or a card.
 */
export const lined = (style: string): VNode => sketched([<path class={style} d={svg.level(10, 2, 18)} />])

/**
 * A chart's `title`, centered over its plot from `left` to `right` pixels.
 */
export const titled = (title: string, left: number, right: number): VNode => (
  <text class={PARTS.heading()} data-part='title' text-anchor='middle' x={svg.fmt((left + right) / 2)} y={14}>{title}</text>
)

/**
 * A mark of a figure drawn small for its key.
 */
export const sketched = (drawing: VNode[]): VNode => (
  <span class='tm-mark-key-mark'><svg aria-hidden='true' viewBox='0 0 20 20'>{drawing}</svg></span>
)

/**
 * The key's entry for the hollow mark of a pass the screen sets aside.
 */
export const screenedKey = (): Named => ({
  mark : sketched([<circle class={residuals.PARTS.hollow()} cx={10} cy={10} r={4} />]),
  name : 'Set aside by the screen, out of every median'
})

/**
 * The key's entry for the dotted line at the median anchor offset.
 */
export const anchorOffsetKey = (): Named => ({
  mark : sketched([<path class={PARTS.dotted()} d={svg.level(10, 2, 18)} />]),
  name : `The median anchor offset, ${centimeters(found.ANCHOR_OFFSET, { signed: true })}`
})
