import { computed, onMounted, ref, watch } from 'vue'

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
 * Holds what every figure on the offsets page reads: the gauge and the pass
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
