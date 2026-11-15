import { useWindowSize }                   from '@vueuse/core'
import { type Ref, type VNode, computed } from 'vue'

import { whole }       from './directives.ts'
import { GaugePicker } from './map.tsx'
import type { Roster } from './plate.tsx'

/**
 * The window width below which the filter opens as a sheet across the
 * window's foot, in pixels.
 */
const NARROW = 640
/**
 * The month's six gaps of 2 px between its seven columns, in pixels.
 */
const GAPS = 12
/**
 * The card's padding where it stands beside the page, and its inner width
 * there, seven columns of 50 px and their gaps, in pixels.
 */
const PAD   = 16
const INNER = 7 * 50 + GAPS

/**
 * Finds the sheet's padding for a window `width` wide: the one nearest
 * 16 px, between 10 and 22 px, that leaves seven whole columns and their
 * gaps between it, so the padding and the columns share one pixel grid.
 */
function padOf(width: number): number {
  let [best, off] = [PAD, Infinity]
  for (
    let columns = Math.floor((width - GAPS) / 7);
    columns > 0 && (width - GAPS - 7 * columns) / 2 <= 22;
    columns--
  ) {
    const room = width - GAPS - 7 * columns
    if (room % 2 || room / 2 < 10) continue
    if (Math.abs(room / 2 - PAD) < off) [off, best] = [Math.abs(room / 2 - PAD), room / 2]
  }
  return best
}

/**
 * Sizes the filter's card for the window: whether it opens as a sheet, its
 * padding, and its inner width.
 */
export function useCard() {
  const { width } = useWindowSize({ includeScrollbar: false })
  const narrow = computed(() => width.value < NARROW)
  const pad    = computed(() => narrow.value ? padOf(width.value) : PAD)
  const inner  = computed(() => narrow.value ? width.value - 2 * pad.value : INNER)
  return { inner, narrow, pad }
}

/**
 * Sets the gauges' map under its small capital tag, the gauge `picked` holds
 * ringed among those `roster` holds, a press writing its gauge to `picked`.
 */
export const mapOf = (roster: Roster, picked: Ref<string>, width: number): VNode => (
  <section aria-label='Gauge' class='relative'>
    <GaugePicker
      picked={picked.value}
      roster={roster}
      width={width}
      onUpdate:picked={(station: string) => { picked.value = station }}
    />
    {whole(
      <span
        class={
            'pointer-events-none absolute top-6 left-6 rounded-4 bg-raised/90 px-6 py-2 caps '
          + 'leading-16 raised-text-ink/72'
        }
      >
        Gauge
      </span>
    )}
  </section>
)

/**
 * Sets the card's reset, which reads `words` and sets the figures back on
 * what the page opens on through `reset`, disabled while they stand there.
 */
export const resetOf = (homed: boolean, words: string, reset: () => void): VNode => whole(
  <button
    aria-disabled={homed}
    data-filter='reset'
    type='button'
    onClick={() => { if (!homed) reset() }}
    class={[
        '-mx-6 cursor-pointer rounded-6 px-6 py-4 caps leading-16 outline-none focus-visible:focus-ring '
      + 'motion-safe:transition-colors duration-hover aria-disabled:cursor-default',
      homed ? 'text-quiet' : 'text-link underline decoration-1 underline-offset-4 hover:wash-ink/5'
    ]}
  >
    {words}
  </button>
)
