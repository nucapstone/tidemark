import { tv } from 'tailwind-variants/lite'
import type { VNode } from 'vue'

/**
 * The lattice's parts: a raised plate with the
 * hairline edge, its drawing at the column's full width, and the two fixed
 * lines beneath it, the name in small capitals over the sentence.
 */
export const PARTS = tv({
  slots: {
    base  : 'tr relative overflow-hidden rounded-8 border border-rule bg-raised select-none',
    foot  : 'grid gap-4 border-t border-rule px-14 py-10',
    named : 'caps text-apricot-text',
    plate : 'block w-full',
    says  : 'm-0 text-14/1.45 text-ink'
  }
})()

/**
 * The flag beside a place one pass number alone covers, its staff at `x` and
 * `y`.
 */
export const flagged = (x: number, y: number): VNode => (
  <path class='fill-apricot-shown' d={`M${x} ${y + 5} V${y - 6} l7 2.6 l-6 2.6 V${y + 5} Z`} />
)

/**
 * The two lines beneath a drawing.
 */
export const foot = (name: string, says: string, slot: string): VNode => (
  <div class={[PARTS.foot(), slot]} aria-live='polite'>
    <span class={PARTS.named()}>{name}</span>
    <p class={PARTS.says()}>{says}</p>
  </div>
)
