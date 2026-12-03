import * as svg                                             from '@tidemark/kit/drawing'
import { tv }                                               from 'tailwind-variants/lite'
import { type ComputedRef, type Ref, type VNode, computed } from 'vue'

import * as data     from '../../../../lib/shared/data/products.ts'
import { useColumn } from '../../../shared/drawn.tsx'
import { paintOf }   from './paint.ts'

/**
 * The layout the figure sets out in its column, a desktop's, a tablet's, or a
 * phone's.
 */
export type Tier = 'desk' | 'phone' | 'tablet'

/**
 * The widths the figure takes its layouts from, the desktop's and the
 * tablet's, and the narrowest it sets anything out at, in pixels.
 */
const FITS = { desk: 1000, least: 270, tablet: 560 } as const
/**
 * How a product's icon stands, in pixels: its side, the radius its one dot
 * takes as a share of the side or each of many as a share of their pitch, and
 * the least radius a dot is drawn at.
 */
const GRAIN = { least: 0.55, many: 3.4, one: 7, side: 22 } as const
/**
 * The figure's parts.
 */
export const PARTS = tv({
  slots: {
    aside   : 'font-numerals text-11 tracking-0.1 text-ink uppercase tabular-nums',
    bar     : 'relative block h-8 rounded-2 raised-ink/8',
    body    : 'grid min-w-0',
    card    : 'm-0 grid cursor-pointer content-start gap-6 rounded-8 border border-rule px-12 py-10 '
            + 'text-left duration-hover hover:wash-ink/4 data-focus-visible:focus-ring '
            + 'motion-safe:transition-colors on:border-ink on:bg-tint',
    cards   : 'grid',
    cell    : 'raised-fill-hue/14 stroke-hue stroke-1',
    facts   : 'font-numerals text-11 tracking-0.1 text-quiet uppercase',
    figure  : 'font-numerals text-24/1 whitespace-nowrap text-ink tabular-nums',
    figures : 'grid grid-cols-2 gap-16',
    grain   : 'block shrink-0',
    is      : 'min-h-36 text-13/1.4 text-quiet',
    long    : 'absolute inset-y-0 left-0 block rounded-2 bg-hue',
    name    : 'font-text text-15/1.25 text-ink',
    plate   : 'grid min-w-0 gap-14 px-14 pt-12 pb-14',
    said    : 'text-13/1.4 text-quiet',
    scale   : 'block h-10 rounded-2',
    ticks   : 'flex justify-between font-numerals text-11 whitespace-nowrap text-ink tabular-nums',
    top     : 'flex flex-wrap items-baseline justify-between gap-x-16 gap-y-2',
    topic   : 'm-0 caps text-quiet'
  },

  variants: {
    tier: {
      desk   : { cards: 'gap-10' },
      phone  : { cards: 'gap-8' },
      tablet : { cards: 'grid-cols-3 gap-10' }
    }
  }
})()
/**
 * The stops of the scale's gradient, one for each step of color.
 */
const STOPS = svg.range(0, data.STEPS, 1).map(paintOf).join(', ')

/**
 * The style that hands the marks inside an element the hue of `product`.
 */
const hued = ({ hue }: data.Product): Record<string, string> => ({ '--tm-hue': `var(--tm-${hue})` })

/**
 * A part's size as a bar on the one scale every product shares.
 */
export const bar = (product: data.Product): VNode => (
  <span aria-hidden='true' class={PARTS.bar()} style={hued(product)}>
    <span class={PARTS.long()} style={{ width: `${svg.fmt(product.part / data.MOST * 100)}%` }} />
  </span>
)

/**
 * `value` set large over what it counts.
 */
export const figure = (value: string, said: string): VNode => (
  <div class='grid content-start gap-2'>
    <span class={PARTS.figure()}>{value}</span>
    <span class={PARTS.facts()}>{said}</span>
  </div>
)

/**
 * One cell of the coarsest grid holding a dot for each sample `product`'s own
 * grid keeps there.
 */
export const grain = (product: data.Product): VNode => {
  const { least, many, one, side } = GRAIN
  const count                      = data.COARSE / product.grid
  const pitch                      = side / count
  const radius                     = count === 1 ? side / one : Math.max(least, pitch / many)
  const spots                      = svg.range(0, count - 1, 1).map(at => svg.fmt((at + 0.5) * pitch))
  return (
    <svg
      aria-label={`${count ** 2} ${count === 1 ? 'sample' : 'samples'} `
                + `in one ${data.spelled(data.COARSE)} cell`}
      class={PARTS.grain()}
      height={side}
      role='img'
      style={hued(product)}
      viewBox={`0 0 ${side} ${side}`}
      width={side}
    >
      <rect class={PARTS.cell()} height={side - 1} rx={2} width={side - 1} x={0.5} y={0.5} />
      {spots.flatMap(cx => spots.map(cy => (
        <circle class='fill-hue' cx={cx} cy={cy} r={svg.fmt(radius)} />
      )))}
    </svg>
  )
}

/**
 * What the level of `product` gives, under its name and who serves it.
 */
export const levelHead = (product: data.Product): VNode => {
  const { is, name } = data.LEVELS[product.level]
  return (
    <div class='grid gap-2'>
      <span class='caps text-ink'>{`${name} · ${data.ownerOf(product)}`}</span>
      <span class={PARTS.is()}>{is}</span>
    </div>
  )
}

/**
 * The scale the colors of `product`'s level are read on, in its own unit.
 */
export const scale = ({ level }: data.Product): VNode => (
  <div class='grid gap-4'>
    <span
      aria-hidden='true'
      class={PARTS.scale()}
      style={{ background: `linear-gradient(to right, ${STOPS})` }}
    />
    <div class={PARTS.ticks()}>
      {[-data.SPAN, 0, data.SPAN].map(off => <span>{data.LEVELS[level].read(off)}</span>)}
    </div>
  </div>
)

/**
 * The element the figure measures its column by, the width inside its plate,
 * and the layout that width takes.
 */
export function useTier(): {
  box   : Ref<HTMLElement | undefined>
  tier  : ComputedRef<Tier>
  width : ComputedRef<number>
} {
  const { across, box } = useColumn()
  const width           = computed(() => Math.max(FITS.least, across.value))
  const tier            = computed((): Tier =>
    width.value < FITS.tablet ? 'phone' : width.value < FITS.desk ? 'tablet' : 'desk')
  return { box, tier, width }
}
