import { WORDS, usePinned }           from '@tidemark/kit/chrome'
import { onKeyStroke, useWindowSize } from '@vueuse/core'
import { type VNode, computed, defineComponent, nextTick, onMounted, ref, watch } from 'vue'

import { declared }               from '../../../lib/shared/identity/declared.ts'
import { whole }                  from './directives.ts'
import { FADE, MOVE }             from './figure.tsx'
import { keyOf, usePort }         from './key.tsx'
import { GaugePicker }            from './map.tsx'
import { CompactMonth, passWord } from './month.tsx'
import { type Family, HOMED, STATION, home, useAddress, useFamily } from './page.ts'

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
 * Writes a padding of `sides` px, in the order CSS reads a padding's sides,
 * each from the site's declared spacing, which holds every whole pixel
 * `padOf` gives and each side worked from it.
 */
const spaced = (...sides: number[]): string => sides.map(side => declared(`space-${side}`)).join(' ')

/**
 * Draws the close's cross, 12 px square.
 */
const cross = (): VNode => (
  <svg aria-hidden='true' class='size-12' viewBox='0 0 12 12'>
    <path class='fill-none stroke-current stroke-1.5' d='M2,2 L10,10 M10,2 L2,10' />
  </svg>
)

/**
 * Sets the page back on the gauge and the pass it opens on, unless it
 * stands there already.
 */
const reset = (): void => { if (!HOMED.value) home() }

/**
 * Holds the filter's state: whether it stands open, hidden once shut, and
 * past its first render, whether a pointer or the focus rests on its key,
 * the card and the key, the room the bars take, and the card's padding and
 * inner width for the window. Escape shuts it, and the focus moves to the
 * card once it has opened and back to the key once it has shut, each once
 * every motion of the card has ended.
 */
function useFilter() {
  const open   = ref(false)
  const hidden = ref(true)
  const moving = ref(false)
  const hot    = ref(false)
  const column = ref<HTMLElement>()
  const key    = ref<HTMLElement>()
  const { top: below } = usePinned(column)
  const { width }      = useWindowSize({ includeScrollbar: false })
  const narrow = computed(() => width.value < NARROW)
  const pad    = computed(() => narrow.value ? padOf(width.value) : PAD)
  const inner  = computed(() => narrow.value ? width.value - 2 * pad.value : INNER)
  const shut   = (): void => { open.value = false }
  onMounted(() => { moving.value = true })
  onKeyStroke('Escape', () => { if (open.value) shut() })
  watch(open, async opened => {
    if (opened) hidden.value = false
    await nextTick()
    // A focus move costs WebKit a long frame, so the focus waits for every motion of the card to end.
    await Promise.allSettled(column.value?.getAnimations().map(motion => motion.finished) ?? [])
    if (open.value !== opened) return
    const held = document.activeElement
    if (opened && !column.value?.contains(held)) column.value?.focus({ preventScroll: true })
    if (opened) return
    if (!held || held === document.body || column.value?.contains(held) || key.value?.contains(held)) {
      key.value?.focus({ preventScroll: true })
    }
    hidden.value = true
  })
  return { below, column, hidden, homed: HOMED, hot, inner, key, moving, narrow, open, pad, shut }
}

/**
 * What the filter's parts read: its state and what every figure reads.
 */
type Filter = ReturnType<typeof useFilter> & { family: Family }

/**
 * Sets the card's head, its title beside its close.
 */
const headOf = ({ pad, shut }: Filter): VNode => (
  <div class='flex items-center justify-between gap-8 border-b border-rule'
    style={{ padding: spaced(pad.value, pad.value, 12) }}>
    {whole(<h2 class='m-0 border-0 p-0 font-title text-21 leading-28 text-ink'>Filters</h2>)}
    <button aria-label='Close the filters'
      class='tm-button tm-button-compact grid size-28 shrink-0 place-items-center p-0' type='button'
      onClick={shut}>
      {cross()}
    </button>
  </div>
)

/**
 * Sets the card's body, the gauges' map under its small capital tag over
 * the month of the gauge's passes, the pass named in the month's header.
 */
const bodyOf = ({ family, inner, pad }: Filter, aside: { aside: () => VNode }): VNode => (
  <div class='min-h-0 flex-1 overflow-y-auto overscroll-contain'
    style={{ padding: spaced(12, pad.value, pad.value) }}>
    <div class='grid gap-12'>
      <section aria-label='Gauge' class='relative'>
        <GaugePicker picked={STATION.value} width={inner.value}
          onUpdate:picked={(station: string) => { STATION.value = station }} />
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
      <section aria-label='Pass'>
        <CompactMonth family={family} width={inner.value}>{aside}</CompactMonth>
      </section>
    </div>
  </div>
)

/**
 * Sets the card's foot, the reset back to the gauge and the pass the page
 * opens on, disabled while they stand.
 */
const footOf = ({ homed, pad }: Filter): VNode => (
  <div class='flex items-center border-t border-rule'
    style={{ padding: spaced(pad.value - 8, pad.value, pad.value - 4) }}>
    {whole(
      <button
        aria-disabled={homed.value}
        data-filter='reset'
        type='button'
        onClick={reset}
        class={[
            '-mx-6 cursor-pointer rounded-6 px-6 py-4 caps leading-16 outline-none focus-visible:focus-ring '
          + 'motion-safe:transition-colors duration-hover aria-disabled:cursor-default',
          homed.value
            ? 'text-quiet'
            : 'text-link underline decoration-1 underline-offset-4 hover:wash-ink/5'
        ]}
      >
        Reset gauge and pass
      </button>
    )}
  </div>
)

/**
 * Places the card: a sheet across the window's foot sliding up from below
 * it where the window runs narrow, and beside the page otherwise, grown from
 * the window's lower right corner as it fades in.
 */
const placeOf = (
  { below, narrow, open } : Filter
): { class: string, style: Record<string, string | number> } => narrow.value
  ? {
      class : 'inset-x-0 bottom-0 rounded-t-16 border-t',
      style : {
        maxHeight : `calc(100dvh - ${below.value + 24}px)`,
        transform : open.value ? 'none' : 'translateY(105%)'
      }
    }
  : {
      class : `right-16 bottom-16 origin-bottom-right rounded-16 border ${open.value ? 'opacity-100' : 'opacity-0'}`,
      style : {
        maxHeight : `calc(100dvh - ${below.value + 32}px)`,
        transform : open.value ? 'none' : 'scale(0.12)',
        width     : `${INNER + 2 * PAD + 2}px`
      }
    }

/**
 * Draws the backdrop and the card over it, which a press on the backdrop
 * shuts.
 */
function overlayOf(filter: Filter, aside: { aside: () => VNode }): VNode[] {
  const { column, hidden, moving, open, shut } = filter
  const placed = placeOf(filter)
  return [
    <div
      aria-hidden='true'
      class={['fixed inset-0', moving.value ? FADE : '', open.value ? 'opacity-100' : 'pointer-events-none opacity-0']}
      data-filter='backdrop'
      style={{
        background : 'var(--vp-backdrop-bg-color)',
        zIndex     : 'var(--vp-z-index-backdrop)'
      }}
      onClick={shut}
    />,
    <div
      aria-label='Filters'
      aria-modal='true'
      ref={column}
      role='dialog'
      tabindex={-1}
      class={[
        'fixed flex flex-col overflow-hidden border-rule bg-raised shadow-lift outline-none',
        placed.class,
        moving.value ? MOVE : '',
        open.value ? '' : 'pointer-events-none'
      ]}
      data-filter='card'
      style={{
        ...placed.style,
        visibility : hidden.value && !open.value ? 'hidden' : 'visible',
        zIndex     : 'calc(var(--vp-z-index-backdrop) + 1)'
      }}
    >
      {headOf(filter)}
      {bodyOf(filter, aside)}
      {footOf(filter)}
    </div>
  ]
}

/**
 * The page's filter: a key at the window's lower right corner naming the
 * gauge and the pass every figure shows beside the port they meet at, which
 * opens a card of the gauges on the coast over a month of the gauge's
 * passes. The card rises from the corner as a dialog beside the page, or
 * as a sheet across the window's foot where the window runs narrow, and
 * each pick moves every figure and is written to the page's address. The
 * words given stand before the key.
 */
export const PageFilter = defineComponent({
  name  : 'PageFilter',
  slots : WORDS,

  setup(_, { slots }) {
    useAddress()
    const filter: Filter = { ...useFilter(), family: useFamily() }
    const aside  = { $stable: true, aside: () => passWord(filter.family) }
    const port   = usePort(filter.family, filter.narrow)
    return () => (
      <div class='contents'>
        {slots.default?.()}
        {keyOf(filter, port.value)}
        {overlayOf(filter, aside)}
      </div>
    )
  }
})
