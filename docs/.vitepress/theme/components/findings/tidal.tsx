import * as svg                                             from '@tidemark/kit/drawing'
import { tv }                                               from 'tailwind-variants/lite'
import { type ComputedRef, type Ref, type VNode, computed } from 'vue'

import { figure }          from '../../../lib/shared/common/lengths.ts'
import type { Wave }       from '../../../lib/shared/findings/tides.ts'
import { LOOK, useColumn } from '../../shared/drawn.tsx'
import { PARTS }           from './parts.tsx'

/**
 * The layout a tide figure sets out in its column, a desktop's, a tablet's, or
 * a phone's.
 */
export type Tier = 'desk' | 'phone' | 'tablet'

/**
 * A chip of small capitals on the plate's own ground, in the ink or the quiet
 * ink, its words nearer its edge where it stands in a narrow row.
 */
export const CHIP = tv({
  base: 'inline-flex min-h-24 items-center gap-6 rounded-pill border border-rule bg-raised py-2 caps '
      + 'leading-1.5 whitespace-nowrap',

  variants: {
    snug: {
      false : 'px-8',
      true  : 'px-4'
    },

    tone: {
      ink   : 'text-ink',
      quiet : 'text-quiet'
    }
  },

  defaultVariants: { snug: false }
})
/**
 * The widths a figure takes its layouts from, inside its plate's own padding
 * and edge, `edges`. The desktop's starts at `desk`, and the tablet's at
 * `tablet`, the least that holds the short records' target with its five names
 * beside its words and the check's five dials over their chips, while `least`
 * is the narrowest a figure sets anything out at.
 */
const FITS = { desk: 1100, edges: 30, least: 270, tablet: 576 } as const
/**
 * Where a plot sits inside its drawing, in pixels from each edge, and its
 * height.
 */
export const FRAME = { bottom: 46, left: 48, right: 14, tall: 280, top: 30 }
/**
 * What a figure's words take to be ringed by their own stroke, drawn beneath
 * their fill.
 */
export const HALO = { 'paint-order': 'stroke', 'stroke-linejoin': 'round' } as const
/**
 * The hue each constituent takes, the three that rise twice a day in the cool
 * hues and the two that rise once in the warm, each clearing the non-text ratio
 * on the plate in both schemes.
 */
const HUES: Readonly<Record<Wave, string>> = {
  K1 : 'var(--tm-october)',
  M2 : 'var(--tm-deep)',
  N2 : 'var(--tm-ube)',
  O1 : 'var(--tm-cashmere-shown)',
  S2 : 'var(--tm-seacaller)'
}

/**
 * The class a mark of `wave` takes while a reader reaches another, `lit`, the
 * figures' own fade unless given another.
 */
export const fadedBut = (lit: Wave | undefined, wave: Wave, faded = 'opacity-20'): string =>
  lit && lit !== wave ? faded : ''

/**
 * The style that hands the marks inside an element the hue of `wave`.
 */
export const hued = (wave: Wave): Record<string, string> => ({ '--tm-hue': HUES[wave] })

/**
 * Gridlines across a log axis, each value set at the plot's left edge.
 */
export const logGrid = (ticks: readonly number[], y: (value: number) => number, left: number, right: number): VNode[] =>
  ticks.flatMap(value => [
    <path class={PARTS.grid()} d={svg.level(y(value), left, right)} />,
    <text class={LOOK.label()} text-anchor='end' x={left - 6} y={svg.fmt(y(value) + 4)}>{figure(value, { trimmed: true })}</text>
  ])

/**
 * The values from `lo` to `hi` a log axis marks, each 1, 2, or 5 times a
 * power of ten.
 */
export const logTicks = (lo: number, hi: number): number[] =>
  svg.range(Math.floor(Math.log10(lo)), Math.ceil(Math.log10(hi)), 1)
    .flatMap(power => [1, 2, 5].map(step => step * 10 ** power))
    .filter(value => value >= lo && value <= hi)

/**
 * Places `value` on a log axis from `lo` to `hi` across `from` to `to`
 * pixels.
 */
export const logged = (lo: number, hi: number, from: number, to: number) => (value: number): number =>
  svg.lerp(from, to, (Math.log(value) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)))

/**
 * The element a tide figure measures its column by, the width its plate leaves
 * inside its own padding, and the layout that width takes.
 */
export function useTier(): {
  box   : Ref<HTMLElement | undefined>
  tier  : ComputedRef<Tier>
  width : ComputedRef<number>
} {
  const { across, box } = useColumn()
  const width           = computed(() => Math.max(FITS.least, across.value - FITS.edges))
  const tier            = computed((): Tier =>
    width.value < FITS.tablet ? 'phone' : width.value < FITS.desk ? 'tablet' : 'desk')
  return { box, tier, width }
}
