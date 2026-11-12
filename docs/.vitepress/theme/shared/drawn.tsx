import { everyValue }                from '@tidemark/kit/chrome'
import type { Grip }                from '@tidemark/kit/controls'
import { type Point, TAU, cross, xy } from '@tidemark/kit/drawing'
import { useDriven }                from '@tidemark/kit/motion'
import { useElementSize }           from '@vueuse/core'
import { tv }                       from 'tailwind-variants/lite'
import { type ComputedRef, type Ref, type VNode, computed, onMounted, ref } from 'vue'

import { ticking } from '../../lib/shared/drawing/frames.ts'

/**
 * What a diagram is set in: a figure holding no selectable words, the drawing
 * on the raised plate with the hairline edge, the words naming what it shows
 * in a slot of their own beneath, and the plain line saying what the drawing
 * assumes. A chart drawn from data fills a plate of its own edge to edge and
 * writes its scale and its notes in the quiet numerals, set in capitals.
 */
export const LOOK = tv({
  slots: {
    base    : 'tr my-24 grid gap-12 select-none',
    chart   : 'wide-children overflow-hidden rounded-8 border border-rule bg-raised',
    drawing : 'block h-auto w-full',
    label   : 'fill-quiet font-numerals text-11 tracking-0.1 uppercase',
    named   : 'fill-quiet caps',
    plate   : 'relative overflow-hidden rounded-8 border border-rule bg-raised',
    said    : 'm-0 text-15/1.45 text-pretty text-ink',
    press   : 'cursor-pointer rounded-6 border border-rule px-8 py-3 caps text-ink duration-hover hover:wash-ink/6 focus-visible:focus-ring aria-pressed:wash-ink/6 data-focus-visible:focus-ring motion-safe:transition-colors on:wash-ink/6',
    row     : 'flex items-start justify-between gap-12',
    sketch  : 'm-0 text-13/1.4 text-pretty text-quiet',
    value   : 'fill-ink font-numerals text-13 tracking-0.1 uppercase tabular-nums',

    handle : 'group cursor-grab outline-none active:cursor-grabbing',
    knob   : 'origin-center duration-hover transform-fill group-hover:scale-108 group-focus-visible:scale-108 motion-safe:transition-transform',
    ring   : 'fill-page stroke-2 group-focus-visible:stroke-link'
  }
})()

/**
 * The face a quantity's letter is set in wherever a drawing or its words set
 * one, the math italic the site's formulas take.
 */
export const MATH = { fontFamily: 'var(--tm-font-math)', fontStyle: 'italic' } as const

/**
 * The width a drawing lays each of its two layouts out at, in pixels, as the
 * docs column runs 688 pixels wide on a wide window and about 342 on a phone.
 * A drawing takes the wide width until its column has been measured.
 */
export const COLUMNS = { narrow: 342, wide: 688 } as const

/**
 * The narrowest column a drawing sets out at its wide layout.
 */
const WIDE_FROM = 520

/**
 * The width of the column a drawing stands in, read from the element around
 * it, and which of its two layouts the drawing sets out at that width, the
 * wide one from `wide` pixels, judged at the wide column's width until the
 * column has been measured.
 */
export function useColumn(wide = WIDE_FROM): { across: ComputedRef<number>, box: Ref<HTMLElement | undefined>, narrow: Readonly<Ref<boolean>> } {
  const box       = ref<HTMLElement>()
  const { width } = useElementSize(box)
  const across    = computed(() => Math.round(width.value) || COLUMNS.wide)
  const narrow    = computed(() => across.value < wide)
  return { across, box, narrow }
}

/**
 * The one of a drawing's two layouts its column sets it out at, and where
 * `across` gives the column's width, that layout `width` pixels wide at it, so
 * a unit the layout sets is a pixel on the page and the drawing's words render
 * at the size their classes set.
 */
export function useLayout<Laid extends Readonly<Record<'narrow' | 'wide', object>>>(layouts: Laid, narrow: Readonly<Ref<boolean>>): ComputedRef<Laid[keyof Laid]>
export function useLayout<Laid extends Readonly<Record<'narrow' | 'wide', object>>>(layouts: Laid, narrow: Readonly<Ref<boolean>>, across: ComputedRef<number>): ComputedRef<Laid[keyof Laid] & { width: number }>
export function useLayout<Laid extends Readonly<Record<'narrow' | 'wide', object>>>(layouts: Laid, narrow: Readonly<Ref<boolean>>, across?: ComputedRef<number>): ComputedRef<Laid[keyof Laid]> {
  return computed(() => {
    const laid = layouts[narrow.value ? 'narrow' : 'wide'] as Laid[keyof Laid]
    return across ? { ...laid, width: across.value } : laid
  })
}

/**
 * How far across `element` a pointer stands, as a share of its width.
 */
export function shareAcross(element: Element, event: PointerEvent): number {
  const box = element.getBoundingClientRect()
  return (event.clientX - box.left) / box.width
}

/**
 * Where a pointer stands in a drawing's own units.
 */
export function inDrawing(drawing: SVGSVGElement | undefined, event: PointerEvent): Point {
  if (!drawing) return [0, 0]
  const box              = drawing.getBoundingClientRect()
  const { height, width } = drawing.viewBox.baseVal
  return [(event.clientX - box.left) / box.width * width, (event.clientY - box.top) / box.height * height]
}

/**
 * A value held at `middle` when a drag lands within `reach` of it, so a reader
 * can find the exact case a drawing names.
 */
export const snapped = (value: number, reach: number, middle = 0): number =>
  Math.abs(value - middle) < reach ? middle : value

/**
 * A grip a drawing stands on the mark it moves, a ring with room around it for
 * a finger, in the hue of what it holds, with two strokes across its middle
 * saying which way it goes.
 */
export const handle = (grip: Grip, at: Point, hue: string, way: 'across' | 'down'): VNode => (
  <g {...grip.slider} {...grip.track} class={LOOK.handle()} transform={`translate(${xy(at)})`}>
    <circle fill='transparent' r={22} />
    <g class={LOOK.knob()}>
      <circle class={[LOOK.ring(), hue]} r={10} />
      <path class={['fill-none stroke-1.5', hue]} d={way === 'down' ? 'M-4 -2.5 H4 M-4 2.5 H4' : 'M-2.5 -4 V4 M2.5 -4 V4'} />
    </g>
  </g>
)

/**
 * Turns a phase once every `seconds` for as long as the page's drawings play
 * and the plate stands on the screen, handing each frame to `write`.
 */
export function useTurning(seconds: number, write: (phase: number) => void, plate: Ref<HTMLElement | undefined>): void {
  let phase = 0
  const loop = ticking(since => {
    phase = (phase + since / seconds * TAU) % TAU
    write(phase)
  })
  useDriven(() => loop, plate)
  onMounted(() => { write(phase) })
}

/**
 * A mark of a figure drawn small for its key.
 */
export const sketched = (drawing: VNode[]): VNode => (
  <span class='tm-mark-key-mark'><svg aria-hidden='true' viewBox='0 0 20 20'>{drawing}</svg></span>
)

/**
 * A pass the comparison's screen sets aside, drawn at `at` as a cross of the
 * quiet ink reaching `r` along each diagonal, in place of the point every
 * other pass takes, carrying any further `attributes` a figure marks its
 * passes by.
 */
export const screenedAt = (at: Point, r = 2.5, attributes: Record<string, string> = {}): VNode =>
  <path class='pen-quiet stroke-1.5' d={cross(at, r)} data-mark='screened' stroke-linecap='round' {...attributes} />

/**
 * Sets the line at a card's foot, a name in small capitals and its value in
 * the numerals on one baseline, holding its room while either changes or
 * stands empty.
 */
export const footOf = (name: string, value: string): VNode => (
  <div class='flex min-h-20 items-baseline justify-between gap-12 border-t border-rule pt-8'>
    <span class='min-w-0 truncate caps text-quiet'>{name}</span>
    <span class='shrink-0 font-numerals text-13 text-ink uppercase tabular-nums'>{value}</span>
  </div>
)

/**
 * Stands a figure's parts one card under the next in the column `held`
 * measures for its width, with every value it draws folded shut beneath as a
 * table.
 */
export const figureOf = (
  held   : { box: Ref<HTMLElement | undefined> },
  visual : string,
  parts  : readonly (VNode | null)[],
  table  : () => VNode[]
): VNode => (
  <div class={LOOK.base()} data-visual={visual} ref={held.box}>
    {parts}
    {everyValue(table)}
  </div>
)
