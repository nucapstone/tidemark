import { everyValue }      from '@tidemark/kit/chrome'
import { noop }            from '@vueuse/core'
import type { Ref, VNode } from 'vue'

import { LOOK, useColumn } from './drawn.tsx'

/**
 * One card of a figure, its name in small capitals and a value in the
 * numerals on one baseline, over its drawing and the foot where one is given.
 */
export const cardOf = (name: string, value: string, body: VNode, foot: VNode | null = null): VNode => (
  <section class={[LOOK.chart(), 'grid min-w-0 grid-cols-1 content-start gap-10 px-14 pt-12 pb-12']}>
    <div class='flex min-h-20 min-w-0 items-baseline justify-between gap-12'>
      <p class='m-0 truncate caps text-quiet'>{name}</p>
      <span class='shrink-0 font-numerals text-13 text-ink uppercase tabular-nums'>{value}</span>
    </div>
    {body}
    {foot}
  </section>
)

/**
 * A mark that glides by its transform and fades, holding still where a reader
 * prefers reduced motion.
 */
export const GLIDE = 'motion-safe:transition-[transform,opacity] duration-settle ease-glide'

/**
 * The line at a card's foot, a name in small capitals and its value in the
 * numerals on one baseline, holding its room while either changes.
 */
export const footOf = (name: string, value: string): VNode => (
  <div class='flex min-h-20 items-baseline justify-between gap-12 border-t border-rule pt-8'>
    <span class='min-w-0 truncate caps text-quiet'>{name}</span>
    <span class='shrink-0 font-numerals text-13 text-ink uppercase tabular-nums'>{value}</span>
  </div>
)

/**
 * What a mark a reader presses takes, read out as `label` and `pressed`, so a
 * press or Enter or the space bar runs `act` on the event that pressed it.
 */
export const pressing = (pressed: boolean, label: string, act: (event: Event) => void): Record<string, unknown> => ({
  'aria-label'   : label,
  'aria-pressed' : pressed,
  'onClick'      : act,
  'onKeydown'    : (event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); act(event) } },
  'role'         : 'button',
  'tabindex'     : 0
})

/**
 * What a mark a reader presses to show it alone takes, so a press or Enter or
 * the space bar shows it and a second one shows every mark again, each press
 * also running `also` on the event that pressed it.
 */
export const pressOf = (
  on    : Ref<number | null>,
  at    : number,
  label : string,
  also  : (event: Event) => void = noop
): Record<string, unknown> => pressing(on.value === at, label, (event: Event) => {
  on.value = on.value === at ? null : at
  also(event)
})

/**
 * Whether the mark at `at` stands at full strength, as every mark does while
 * none is pressed.
 */
export const litAt = (on: Ref<number | null>, at: number): boolean => on.value === null || on.value === at

/**
 * What one figure of cards holds, its column, the column's width less the
 * card's padding, and whether it lays out narrow.
 */
export function useFigure() {
  const { across, box, narrow } = useColumn(560)
  return { across, box, narrow, width: () => across.value - 30 }
}

export type Figure = ReturnType<typeof useFigure>

/**
 * A figure as the site's figures stand, its parts one under the next in the
 * column `held` measures for its width, with every value `table` sets folded
 * shut beneath.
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
