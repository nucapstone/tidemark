import {
  createSharedComposable,
  useElementBounding,
  useWindowSize
} from '@vueuse/core'
import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'

import * as gauges   from '../../../lib/shared/findings/gauges.ts'
import * as found    from '../../../lib/shared/findings/traces.ts'
import { useColumn } from '../../shared/drawn.tsx'

/**
 * The gauge every figure on the offsets page shows, held once for the page,
 * so the page's filter moves every figure at once.
 */
export const STATION = ref(found.OPENS_AT)
/**
 * The pass every figure on the offsets page shows, under its cycle and pass.
 */
export const PASS = ref(found.OPENS.key)

/**
 * The filter's key, which the card a mark of a figure opens rises out of.
 */
export const KEY = shallowRef<HTMLElement>()

/**
 * Moves the pass, where the gauge `station` does not hold it, to the
 * gauge's middle pass, the one its trace falls back on.
 */
function follow(station: string): void {
  PASS.value = found.keyOf(gauges.traceAt(gauges.tracedOf(station), PASS.value))
}
watch(STATION, follow, { flush: 'sync' })

/**
 * Whether the page stands on the gauge and the pass it opens on.
 */
export const HOMED = computed(() => STATION.value === found.OPENS_AT && PASS.value === found.OPENS.key)

/**
 * Sets the page back on the gauge and the pass it opens on.
 */
export function home(): void {
  STATION.value = found.OPENS_AT
  PASS.value    = found.OPENS.key
}

/**
 * The room a card's own padding and hairline take from the column, in
 * pixels, fourteen each side and the edge.
 */
const INSET = 30
/**
 * The gap between two cards side by side, in pixels.
 */
const GAP = 14
/**
 * How the card a mark opens stands, its `edge` inside the window's corner
 * and its `inset` around the filter's key, in pixels.
 */
const DOCKING = { edge: 16, inset: 8 } as const

/**
 * Reads the gauge and the pass from the page's address once the filter
 * mounts, a pass's cycle and pass joined there by a dash, and writes each
 * pick back to it.
 */
export function useAddress(): void {
  onMounted(() => {
    const asked = new URLSearchParams(location.search)
    const gauge = asked.get('gauge')
    const named = asked.get('pass')?.replace('-', '/')
    if (named && found.CROSSINGS.some(one => one.key === named)) PASS.value = named
    if (gauge && gauges.TRACED.some(one => one.station === gauge)) STATION.value = gauge
    follow(STATION.value)
  })
  watch([STATION, PASS], ([gauge, key]) => {
    const url = new URL(location.href)
    url.searchParams.set('gauge', gauge)
    url.searchParams.set('pass', key.replace('/', '-'))
    history.replaceState(history.state, '', url)
  })
}

/**
 * Seats the filter's key and the card a mark opens out of it in the
 * window's foot, the card `DOCKING` sets inside the corner and around the
 * key, its foot left open for the key, the two in the window's lower right
 * corner, or centered on the margin VitePress sets the page's outline in
 * from 1280 px, the card as wide as that margin or as the key and its
 * inset, whichever is wider. The card carries the key's height and how far
 * the key sits in from each of its sides, which its swell opens out from.
 */
const useDock = createSharedComposable(() => {
  const { edge, inset } = DOCKING
  const outline   = (): HTMLElement | null | undefined => KEY.value && document.querySelector('.VPDoc .aside')
  const key       = reactive(useElementBounding(KEY))
  const margin    = reactive(useElementBounding(outline))
  const { width } = useWindowSize({ includeScrollbar: false })
  const across    = computed(() => Math.max(margin.width, key.width + 2 * inset))
  const corner    = computed(() => width.value - edge - across.value / 2)
  const middle    = computed(() => margin.width > 0
    ? Math.min(margin.left + margin.width / 2, corner.value)
    : corner.value)
  return {
    card: computed(() => ({
      '--tm-key-height' : `${key.height}px`,
      '--tm-swell-x'    : `${(across.value - key.width) / 2 - inset}px`,
      left              : `${middle.value - across.value / 2}px`,
      paddingBottom     : `${key.height + 2 * inset}px`,
      width             : `${across.value}px`,
      zIndex            : 'calc(var(--vp-z-index-local-nav) + 1)'
    })),
    key: computed(() => ({
      bottom   : `${edge + inset}px`,
      maxWidth : `calc(100vw - ${2 * (edge + inset)}px)`,
      right    : `${width.value - middle.value - key.width / 2}px`
    }))
  }
})

/**
 * Where the filter's key and the card a mark opens out of it stand.
 */
export type Dock = ReturnType<typeof useDock>

/**
 * Holds what every figure on the offsets page reads: the gauge and the pass
 * the page's filter picks, the gauge's passes, its trace for the pass, the
 * crossing the pass names, where the filter's key and the card a mark opens
 * stand, and the column, beside the width a drawing takes inside one card
 * spanning the column and inside one of two cards side by side.
 */
export function useFamily() {
  const { across, box, narrow } = useColumn(560)
  const shown    = computed(() => gauges.tracedOf(STATION.value))
  const trace    = computed(() => gauges.traceAt(shown.value, PASS.value))
  const crossing = computed(() => gauges.crossingOf(PASS.value))
  const full     = computed(() => across.value - INSET)
  const half     = computed(() => narrow.value ? full.value : Math.floor((across.value - GAP) / 2) - INSET)
  const dock     = useDock()
  return { across, box, crossing, dock, full, half, narrow, pass: PASS, shown, station: STATION, trace }
}

/**
 * What every figure on the offsets page reads.
 */
export type Family = ReturnType<typeof useFamily>
