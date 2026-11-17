import { landing } from '@tidemark/kit/controls'
import {
  type MaybeElement,
  createSharedComposable,
  useElementBounding,
  useEventListener,
  useWindowSize
} from '@vueuse/core'
import { computed, nextTick, onMounted, reactive, shallowRef, watch } from 'vue'

import * as gauges       from '../../../lib/shared/findings/gauges.ts'
import * as found        from '../../../lib/shared/findings/traces.ts'
import type { Opening }  from '../../../lib/shared/site/content-schemas.ts'
import { useColumn }     from '../../shared/drawn.tsx'
import { PASS, STATION } from '../../shared/picks.ts'

/**
 * The filter's key, which the card a mark of a figure opens rises out of.
 */
export const KEY = shallowRef<MaybeElement>()

/**
 * The figure pill over the filter's key, where the page holds a figure the
 * pick drives.
 */
export const PILL = shallowRef<MaybeElement>()

/**
 * Moves the pass, where the gauge `station` holds a pass but not this one,
 * to the gauge's middle pass, the one its trace falls back on.
 */
function follow(station: string): void {
  if (gauges.TRACED.some(one => one.station === station)) {
    PASS.value = found.keyOf(gauges.traceAt(gauges.tracedOf(station), PASS.value))
  }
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
 * The figures on any Findings page that follow the page's pick, by the
 * opening each is placed as, which the page's filter counts.
 */
export const FOLLOWING: readonly Opening[] = ['traced', 'telescope', 'crossing', 'spread-rings', 'pass-lanes', 'jumps']

/**
 * Binds the arrow keys on a run of pass marks, the passes `keys` in the order
 * they stand, to step the page's pass from the run's stop `stop` to the next
 * pass or the one before, Home and End taking it to the first pass and the
 * last, and move the keyboard's focus onto its mark.
 */
export const steppingOf = (keys: readonly string[], stop: string): Record<string, unknown> => ({
  onKeydown: (event: KeyboardEvent): void => {
    const at = keys.indexOf(stop)
    const to = at < 0 ? undefined : landing(event.key, at, keys.length, false)
    if (to === undefined) return
    event.preventDefault()
    const next = keys[to]!
    const run  = event.currentTarget as Element
    PASS.value = next
    void nextTick(() => { run.querySelector<SVGElement>(`[data-pass="${next}"][tabindex="0"]`)?.focus() })
  }
})

/**
 * The pass of a run of pass marks, the passes `keys` in the order they stand,
 * that the Tab key stops on, the page's pass where the run holds it and its
 * first pass elsewhere.
 */
export const stopOf = (keys: readonly string[]): string =>
  keys.includes(PASS.value) ? PASS.value : keys[0] ?? ''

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
 * How the card a mark opens stands, in pixels: its `edge` inside the window's
 * corner, its `inset` around the filter's key, its `least` width, which holds
 * its widest row ("SWOT − Gauge −26.2 cm ±0.1 cm", 326 px with its left
 * padding) beside its right padding and edge, and the `rise` the figure pill
 * keeps above the key, as the filter's `over` slot sets it, which its foot
 * clears beside the pill's own height.
 */
const DOCKING = { edge: 16, inset: 8, least: 340, rise: 8 } as const

/**
 * The page's address naming the gauge `gauge` and the pass `key`.
 */
function addressOf(gauge: string, key: string): URL {
  const url = new URL(location.href)
  url.searchParams.set('gauge', gauge)
  url.searchParams.set('pass', key.replace('/', '-'))
  return url
}

/**
 * The gauge, one of `stations`, and the pass the page's address names, a
 * pass's cycle and pass joined there by a dash, each left out where the
 * address names none of them.
 */
function askedOf(stations: readonly string[]): { gauge?: string, pass?: string } {
  const asked = new URLSearchParams(location.search)
  const gauge = asked.get('gauge') ?? ''
  const pass  = asked.get('pass')?.replace('-', '/') ?? ''
  return {
    gauge : stations.includes(gauge) ? gauge : undefined,
    pass  : found.CROSSINGS.some(one => one.key === pass) ? pass : undefined
  }
}

/**
 * Sets the page's pick to the gauge and the pass its address names.
 *
 * Returns:
 *   Whether the pick moved.
 */
function readAddress(stations: readonly string[]): boolean {
  const was = [STATION.value, PASS.value]
  const { gauge, pass } = askedOf(stations)
  if (gauge) STATION.value = gauge
  if (pass) PASS.value = pass
  return STATION.value !== was[0] || PASS.value !== was[1]
}

/**
 * Reads the gauge, one of `stations`, and the pass from the page's address
 * once the filter mounts and again as the browser steps back or forward, and
 * writes each pick to a new entry of the browser's history, so its back button
 * returns to the pick before. Each new entry holds no state, which the site's
 * router reads as a step it has no page to load for, whereas the entry the
 * page opened on keeps the router's state and the scroll it stood at, so a
 * step forward to it from another page loads the page.
 */
export function useAddress(stations: readonly string[]): void {
  onMounted(() => {
    if (readAddress(stations)) history.replaceState(history.state, '', addressOf(STATION.value, PASS.value))
  })
  useEventListener('popstate', () => { readAddress(stations) })
  watch([STATION, PASS], ([gauge, key], [was, held]) => {
    const asked = askedOf(stations)
    if (asked.gauge === gauge && asked.pass === key) return
    const state = history.state === null ? null : { ...history.state, scrollPosition: window.scrollY }
    history.replaceState(state, '', addressOf(was, held))
    history.pushState(null, '', addressOf(gauge, key))
  })
}

/**
 * Seats the filter's key and the card a mark opens out of it in the
 * window's foot, the card `DOCKING` sets inside the corner and around the
 * key, its foot left open for the key, the two in the window's lower right
 * corner, or centered on the margin VitePress sets the page's outline in
 * from 1280 px, the card as wide as that margin, as the key and its inset,
 * or as its least width, whichever is widest, its foot lifted clear of the
 * key's figure pill where the key carries one. The card carries the key's
 * height and how far the key sits in from each of its sides, which its swell
 * opens out from.
 */
const useDock = createSharedComposable(() => {
  const { edge, inset, least, rise } = DOCKING
  const outline   = (): HTMLElement | null | undefined => KEY.value && document.querySelector('.VPDoc .aside')
  const key       = reactive(useElementBounding(KEY))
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

/**
 * Holds what every Findings figure following the page's pick reads: the
 * gauge and the pass the page's filter picks, the gauge's passes, its trace
 * for the pass, the crossing the pass names, where the filter's key and the
 * card a mark opens stand, and the column, beside the width a drawing takes
 * inside one card spanning the column and inside one of two cards side by
 * side.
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
