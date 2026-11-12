import { DURATIONS, smoothstep } from '@tidemark/kit/drawing'
import { useSettled }   from '@tidemark/kit/motion'
import { refDebounced } from '@vueuse/core'
import { quantile }     from 'd3-array'
import { type ComputedRef, type Ref, type ShallowRef, computed, reactive, ref, shallowRef } from 'vue'

import { PACE, type Stage, moments } from '../../../lib/shared/heights/pace.ts'
import * as pass                     from '../../../lib/shared/heights/pass.ts'
import { median, spread }            from '../../../lib/shared/heights/statistics.ts'

/**
 * What loads each gauge's pass but the one the page opens on, keyed by the
 * gauge, each from the `pass-<key>.json` file `Example.document` writes in a
 * chunk of its own read only once a reader picks the gauge.
 */
const LOADERS = new Map(Object.entries(import.meta.glob<pass.Document>('../../../lib/rendered/pass-*.json', { import: 'default' }))
  .map(([path, load]) => [path.slice(path.lastIndexOf('/pass-') + '/pass-'.length, -'.json'.length), load]))

/**
 * Every gauge the page holds a pass at, the one it opens on among them.
 */
export const GAUGES: ReadonlySet<string> = new Set([pass.PASS.station, ...LOADERS.keys()])

/**
 * Reads the pass at the gauge keyed `station`.
 */
const read = async (station: string): Promise<pass.Gauged> => station === pass.PASS.station
  ? pass.OPENING
  : new pass.Gauged(await LOADERS.get(station)!())

/**
 * The bin widths in centimeters the bins may take, the narrowest first, the
 * most bins either side of the height, the share of the heights that may
 * stand past the bins, and the fewest centimeters the bins reach.
 */
const BINS = { farthest: 0.05, least: 30, most: 30, sizes: [1, 2, 5, 10, 20, 50, 100, 200, 500] } as const

/**
 * How far the bins reach either side of the height and how wide each bin
 * stands, both in centimeters.
 */
export interface Reach {
  reach : number
  size  : number
}

/**
 * The milliseconds the widget waits after a setting stops moving before it
 * reduces the pass again, as long as a pressed control takes to glide to
 * its new state.
 */
const SETTLE = DURATIONS.enter

/**
 * How many spreads either side of the median the bins reach at most, past
 * the two the clipping keeps with room to spare.
 */
const SPREADS = 5

/**
 * The bins a gauge's pass stacks in, read once from the samples its defaults
 * leave usable, so they hold still while a reader moves the ring: as far
 * either side of the median as all but the farthest heights stand, never
 * past `SPREADS` spreads, in the narrowest width that keeps them to
 * `BINS.most` bins a side, never under `BINS.least` centimeters.
 */
export function reachOf(gauged: pass.Gauged): Reach {
  const heights = gauged.selected(gauged.defaults).usable.map(sample => sample.height)
  if (heights.length === 0) return { reach: BINS.least, size: 1 }
  const middle = median(heights)
  const far    = quantile(heights, 1 - BINS.farthest, height => Math.abs(height - middle)) ?? 0
  const wide   = Math.min(far, SPREADS * spread(heights)) * 100
  const size   = BINS.sizes.find(one => wide / one <= BINS.most) ?? BINS.sizes.at(-1)!
  return { reach: Math.max(BINS.least, Math.ceil(wide / (5 * size)) * 5 * size), size }
}

/**
 * How the samples stand at one moment, the samples of the pass they stand in,
 * and how long each sample waits before it moves to stand so, in
 * milliseconds.
 */
interface Moment {
  samples : readonly pass.Sample[]
  stage   : Stage
  waits   : ReadonlyMap<pass.Sample, number>
}

/**
 * One reader's reading of a pass at a gauge: the gauge's key, its pass once
 * read, whether a pick is still loading or failed, the settings as a reader
 * moves them and as they settle, the samples those leave, the height they
 * give, the bins the gauge's pass stacks in, the moment the drawing shows,
 * the reach ring's radius and the height's figure as each glides, and the
 * pick that reads another gauge's pass.
 */
export interface Reading {
  failed   : Ref<boolean>
  gauged   : ShallowRef<pass.Gauged>
  loading  : Ref<boolean>
  moment   : ComputedRef<Moment>
  reach    : ComputedRef<Reach>
  reduced  : ComputedRef<pass.Reduced | null>
  ring     : Readonly<Ref<number>>
  selected : ComputedRef<pass.Selected>
  settings : pass.Settings
  settled  : Readonly<Ref<pass.Settings>>
  shown    : Readonly<Ref<number>>
  station  : Ref<string>
  pick     : (station: string) => Promise<void>
}

/**
 * Follows the samples from moment to moment, timing each sample's move from
 * how it stood a moment before, and moving none on a newly picked gauge.
 */
function useMoment(gauged: ShallowRef<pass.Gauged>, selected: ComputedRef<pass.Selected>, reduced: ComputedRef<pass.Reduced | null>, settled: Readonly<Ref<pass.Settings>>): ComputedRef<Moment> {
  return computed<Moment>(previous => {
    const { usable, within } = selected.value
    const stage: Stage = {
      height : reduced.value?.height ?? null,
      kept   : new Set(usable.filter((_, place) => reduced.value?.kept[place])),
      radius : settled.value.radius,
      usable : new Set(usable),
      within : new Set(within)
    }
    const { samples } = gauged.value
    const timed = previous?.samples === samples ? moments(previous.stage, stage) : new Map<pass.Sample, number>()
    return { samples, stage, waits: new Map([...timed].map(([sample, seconds]) => [sample, Math.round(seconds * 1000)])) }
  })
}

/**
 * A copy of `settings` sharing no array with it.
 */
const copied = (settings: pass.Settings): pass.Settings => ({ ...settings, surfaces: [...settings.surfaces] })

/**
 * Opens a reading on the pass the page opens on under the defaults
 * `tidemark run` takes. A pick reads the gauge's pass and starts it again
 * from that pass's own defaults, leaving a pick a later one overtook unread.
 */
export function useReading(): Reading {
  const gauged   = shallowRef(pass.OPENING)
  const station  = ref(pass.PASS.station)
  const loading  = ref(false)
  const failed   = ref(false)
  const settings = reactive(copied(pass.DEFAULTS))
  const settled  = refDebounced(computed(() => copied(settings)), SETTLE)
  const selected = computed(() => gauged.value.selected(settled.value))
  const reduced  = computed(() => selected.value.usable.length >= settled.value.fewest
    ? gauged.value.reductionOf(settled.value)
    : null)
  const pick = async (key: string): Promise<void> => {
    station.value = key
    loading.value = true
    try {
      const next = await read(key)
      if (station.value !== key) return
      failed.value = false
      Object.assign(settings, copied(next.defaults))
      gauged.value = next
    } catch {
      failed.value = true
    } finally {
      if (station.value === key) loading.value = false
    }
  }
  return {
    failed,
    gauged,
    loading,
    moment : useMoment(gauged, selected, reduced, settled),
    pick,
    reach  : computed(() => reachOf(gauged.value)),
    reduced,
    ring   : useSettled(() => settled.value.radius, () => true, PACE.ring * 1000, smoothstep),
    selected,
    settings,
    settled,
    shown  : useSettled(computed<number>(last => reduced.value?.height ?? last ?? 0), () => true, PACE.clip * 1000, smoothstep),
    station
  }
}
