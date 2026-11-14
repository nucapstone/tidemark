import { type Point }                                from '@tidemark/kit/drawing'
import { computed, onMounted, ref, shallowRef, watch } from 'vue'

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
 * What a mark naming the gauge `station` takes in any Findings figure, read
 * out as `label`, pressed while the gauge stands picked, and carrying the
 * gauge's key, so a press or Enter or the space bar picks the gauge for
 * every figure and sets `LAUNCH` at the mark's middle.
 */
export const pickOf = (station: string, label: string): Record<string, unknown> => ({
  ...pressing(STATION.value === station, label, (event: Event) => {
    const box     = (event.currentTarget as Element).getBoundingClientRect()
    LAUNCH.value  = [box.left + box.width / 2, box.top + box.height / 2]
    STATION.value = station
  }),
  'data-station': station
})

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
 * Reads the gauge, one of `stations`, and the pass from the page's address
 * once the filter mounts, a pass's cycle and pass joined there by a dash,
 * and writes each pick back to it.
 */
export function useAddress(stations: readonly string[]): void {
  onMounted(() => {
    const asked = new URLSearchParams(location.search)
    const gauge = asked.get('gauge')
    const named = asked.get('pass')?.replace('-', '/')
    if (named && found.CROSSINGS.some(one => one.key === named)) PASS.value = named
    if (gauge && stations.includes(gauge)) STATION.value = gauge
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
