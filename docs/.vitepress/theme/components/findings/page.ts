import { landing }                                                         from '@tidemark/kit/controls'
import { type Point }                                                      from '@tidemark/kit/drawing'
import { useEventListener }                                                from '@vueuse/core'
import { type Ref, computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'

import * as gauges      from '../../../lib/shared/findings/gauges.ts'
import * as found       from '../../../lib/shared/findings/traces.ts'
import type { Opening } from '../../../lib/shared/site/content-schemas.ts'
import { pressing }     from '../../shared/cards.tsx'
import { useColumn }    from '../../shared/drawn.tsx'

/**
 * The gauge every Findings figure shows, held once for the site, so the
 * page's filter and a press on a gauge in any figure move every figure at
 * once.
 */
export const STATION = ref(found.OPENS_AT)
/**
 * The pass every figure on the offsets page shows, under its cycle and pass.
 */
export const PASS = ref(found.OPENS.key)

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
 * The middle of the last mark a reader pressed in a Findings figure, in the
 * window's pixels, which the page's filter reads to send a dot from it into
 * its key.
 */
export const LAUNCH = shallowRef<Point | null>(null)

/**
 * The figures on any Findings page that follow the page's pick, by the
 * opening each is placed as, which the page's filter counts.
 */
export const FOLLOWING: readonly Opening[] = ['traced', 'telescope', 'crossing', 'spread-rings', 'pass-lanes', 'jumps']

/**
 * The classes every mark a press picks the page's gauge or pass by takes, the
 * pointer over it and, while the keyboard's focus stands on it, a stroke in
 * the link's color about its first part, the area a press lands in.
 */
const PICKING = 'cursor-pointer outline-none focus-visible:[&>:first-child]:stroke-link '
              + 'focus-visible:[&>:first-child]:stroke-2'

/**
 * What a mark setting `held` to `value` takes in any Findings figure, read
 * out as `label` and pressed while `held` stands on `value`, so a press or
 * Enter or the space bar sets it for every figure and sets `LAUNCH` at the
 * mark's middle.
 */
const picking = (held: Ref<string>, value: string, label: string): Record<string, unknown> => ({
  ...pressing(held.value === value, label, (event: Event) => {
    const box    = (event.currentTarget as Element).getBoundingClientRect()
    LAUNCH.value = [box.left + box.width / 2, box.top + box.height / 2]
    held.value   = value
  }),
  class: PICKING
})

/**
 * What a mark naming the pass `key`, its cycle and pass, takes, read out as
 * `label`, so a press picks the pass for every figure, the Tab key stopping on
 * it where it is the pass `stop` of its run of pass marks.
 */
export const passOf = (key: string, label: string, stop: string): Record<string, unknown> =>
  ({ ...picking(PASS, key, label), 'data-pass': key, 'tabindex': key === stop ? 0 : -1 })

/**
 * What a mark naming the gauge `station` takes, read out as `label`, so a
 * press picks the gauge for every figure.
 */
export const pickOf = (station: string, label: string): Record<string, unknown> =>
  ({ ...picking(STATION, station, label), 'data-station': station })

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
  if (pass) PASS.value = pass
  if (gauge) STATION.value = gauge
  follow(STATION.value)
  return STATION.value !== was[0] || PASS.value !== was[1]
}

/**
 * Reads the gauge, one of `stations`, and the pass from the page's address
 * once the filter mounts and again as the browser steps back or forward, and
 * writes each pick to a new entry of the browser's history, so its back button
 * returns to the pick before. Each entry holds no state, which the site's
 * router reads as a step it has no page to load for.
 */
export function useAddress(stations: readonly string[]): void {
  onMounted(() => {
    if (readAddress(stations)) history.replaceState(history.state, '', addressOf(STATION.value, PASS.value))
  })
  useEventListener('popstate', () => { readAddress(stations) })
  watch([STATION, PASS], ([gauge, key], [was, held]) => {
    const asked = askedOf(stations)
    if (asked.gauge === gauge && asked.pass === key) return
    history.replaceState(null, '', addressOf(was, held))
    history.pushState(null, '', addressOf(gauge, key))
  })
}

/**
 * Holds what every Findings figure following the page's pick reads: the gauge and the pass
 * the page's filter picks, the gauge's passes, its trace for the pass, the
 * crossing the pass names, and the column, beside the width a drawing takes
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
  return { across, box, crossing, full, half, narrow, pass: PASS, shown, station: STATION, trace }
}

/**
 * What every figure on the offsets page reads.
 */
export type Family = ReturnType<typeof useFamily>
