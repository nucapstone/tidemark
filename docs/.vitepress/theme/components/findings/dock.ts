import {
  type MaybeElement,
  createSharedComposable,
  useElementBounding,
  useWindowSize
} from '@vueuse/core'
import { computed, reactive, shallowRef } from 'vue'

/**
 * How the card a mark opens stands, in pixels: its `edge` inside the window's
 * corner, its `inset` around the filter's key, its `least` width, which holds
 * its widest row ("SWOT − Gauge −26.2 cm ±0.1 cm", 326 px with its left
 * padding) beside its right padding and edge, and the `rise` the figure pill
 * keeps above the key, as the filter's `over` slot sets it, which its foot
 * clears beside the pill's own height.
 */
const DOCKING = { edge: 16, inset: 8, least: 340, rise: 8 } as const
/**
 * The filter's key, which the card a mark of a figure opens rises out of.
 */
export const FILTER_KEY = shallowRef<MaybeElement>()
/**
 * The figure pill over the filter's key, where the page holds a figure the
 * pick drives.
 */
export const PILL = shallowRef<MaybeElement>()

/**
 * Seats the filter's key and the card a mark opens out of it in the window's
 * foot, in its lower right corner or, from 1280 px, centered on the margin
 * VitePress sets the page's outline in. The card stands inside the corner and
 * around the key as `DOCKING` sets it, as wide as the margin, as the key and
 * its inset, or as its least width, whichever is widest, and leaves its foot
 * open for the key, lifted clear of the key's figure pill where the key
 * carries one. It carries the key's height and how far the key sits in from
 * each of its sides, which its swell opens out from.
 */
export const useDock = createSharedComposable(() => {
  const { edge, inset, least, rise } = DOCKING
  const outline = (): HTMLElement | null | undefined =>
    FILTER_KEY.value && document.querySelector<HTMLElement>('.VPDoc .aside')
  const key       = reactive(useElementBounding(FILTER_KEY))
  const margin    = reactive(useElementBounding(outline))
  const pill      = reactive(useElementBounding(PILL))
  const lift      = computed(() => pill.height > 0 ? pill.height + rise : 0)
  const { width } = useWindowSize({ includeScrollbar: false })
  const across    = computed(() => Math.max(margin.width, key.width + 2 * inset, least))
  const corner    = computed(() => width.value - edge - across.value / 2)
  const middle    = computed(() => margin.width > 0
    ? Math.min(margin.left + margin.width / 2, corner.value)
    : corner.value)
  return {
    card: computed(() => ({
      '--tm-key-height' : `${key.height}px`,
      '--tm-swell-x'    : `${(across.value - key.width) / 2 - inset}px`,
      left              : `${middle.value - across.value / 2}px`,
      paddingBottom     : `${key.height + 2 * inset + lift.value}px`,
      width             : `${across.value}px`,
      zIndex            : 'calc(var(--vp-z-index-local-nav) + 1)'
    })),
    key: computed(() => ({
      bottom   : 'var(--tm-space-24)',
      maxWidth : 'calc(100vw - var(--tm-space-48))',
      right    : `${width.value - middle.value - key.width / 2}px`,
      zIndex   : 'calc(var(--vp-z-index-local-nav) + 2)'
    }))
  }
})

/**
 * Where the filter's key and the card a mark opens out of it stand.
 */
export type Dock = ReturnType<typeof useDock>
