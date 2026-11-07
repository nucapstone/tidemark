import { flag, smoothstep }                                       from '@tidemark/kit/drawing'
import { useSettled }                                             from '@tidemark/kit/motion'
import { useElementSize }                                         from '@vueuse/core'
import { type PropType, type VNode, computed, defineComponent, ref } from 'vue'

import { PACE, type Stage, moments } from '../../../lib/shared/heights/pace.ts'
import type * as pass                from '../../../lib/shared/heights/pass.ts'
import { binned, stacked }           from './bins.tsx'
import { type Frame, framed }        from './frame.ts'
import { cellsOn, disc }             from './map.tsx'
import { PARTS }                     from './parts.ts'

/**
 * The narrowest the drawing lays itself out for, in pixels.
 */
const NARROWEST = 320

/**
 * The words beneath the readout's figure, naming the reduction and the
 * samples it rests on, or why the pass gives no height.
 */
function said(selected: pass.Selected, reduced: pass.Reduced | null, settings: pass.Settings): string {
  const within = `${selected.within.length} within ${(settings.radius / 1000).toFixed(2)} km`
  if (!reduced) {
    return `${selected.usable.length} of the ${within} meet every condition, fewer than the ${settings.fewest} a pass needs`
  }
  const usable = `${selected.usable.length} usable, ${within}`
  return settings.reduction === 'clipped'
    ? `Clipped at two spreads, ${reduced.count} kept of ${usable}`
    : `The median above the ellipsoid of ${usable}`
}

/**
 * A height above the ellipsoid in meters to three places, its minus sign set
 * as one.
 */
const meters = (height: number): string => `${height.toFixed(3).replace('-', '−')} m`

/**
 * The readout in its slot on the drawing, the height as one figure gliding
 * from the last, or the words that the pass gives none, above what it rests
 * on, held busy for a screen reader until the figure lands on the height.
 */
function readout(frame: Frame, shown: number, reduced: pass.Reduced | null, words: string): VNode {
  const [x, y] = frame.read
  return (
    <div
      aria-busy={reduced !== null && shown !== reduced.height}
      aria-live='polite'
      class={PARTS.readout()}
      data-beside={flag(frame.side)}
      style={{ left: `${x}px`, top: `${y}px`, width: `${frame.reads}px` }}
    >
      <p class={PARTS.figure()}>{reduced ? meters(shown) : 'No height'}</p>
      <p class={PARTS.said()}>{words}</p>
    </div>
  )
}

/**
 * The drawing of one pass reduced, as wide as its plate: the pass's cells
 * around the gauge beside, or above on a narrow plate, the height read out
 * over the usable samples stacked in centimeter bins about it, with its
 * uncertainties across the foot. The reach ring glides to each new radius
 * and the height's figure to each new height on the smoothstep, and each
 * sample a change takes or gives goes or comes at the moment `moments` gives
 * it, its bead flying between its cell and its bin.
 */
export const PassDrawing = defineComponent({
  name  : 'PassDrawing',
  props : {
    reduced  : { default: null, type: Object as PropType<pass.Reduced | null> },
    selected : { required: true, type: Object as PropType<pass.Selected> },
    settings : { required: true, type: Object as PropType<pass.Settings> }
  },

  setup(props) {
    const moment = computed<{ stage: Stage, waits: ReadonlyMap<pass.Sample, number> }>(previous => {
      const stage: Stage = {
        height : props.reduced?.height ?? null,
        kept   : new Set(props.selected.usable.filter((_, place) => props.reduced?.kept[place])),
        radius : props.settings.radius,
        usable : new Set(props.selected.usable),
        within : new Set(props.selected.within)
      }
      const timed = previous ? moments(previous.stage, stage) : new Map<pass.Sample, number>()
      return { stage, waits: new Map([...timed].map(([sample, seconds]) => [sample, Math.round(seconds * 1000)])) }
    })
    const reach     = useSettled(() => props.settings.radius, () => true, PACE.ring * 1000, smoothstep)
    const height    = useSettled(computed<number>(last => props.reduced?.height ?? last ?? 0), () => true, PACE.clip * 1000, smoothstep)
    const plate     = ref<HTMLElement>()
    const { width } = useElementSize(plate, { height: 0, width: 640 })
    const bins      = computed(() => binned(props.selected.usable, moment.value.stage.height))
    const frame     = computed(() => framed(Math.max(NARROWEST, Math.round(width.value)), bins.value.tallest))
    const cells     = computed(() => cellsOn(frame.value))
    return () => (
      <div class={PARTS.plate()} ref={plate}>
        <svg
          class={PARTS.sheet()}
          aria-label={`The pass's samples around the gauge, those within ${(props.settings.radius / 1000).toFixed(2)} km `
          + 'that meet every condition stacked by height'}
          role='img'
          viewBox={`0 0 ${frame.value.width} ${frame.value.height}`}
        >
          {disc(frame.value, cells.value, moment.value.stage, reach.value, moment.value.waits)}
          {stacked(frame.value, bins.value, moment.value.stage, props.reduced, props.settings.reduction === 'clipped', moment.value.waits)}
        </svg>
        {readout(frame.value, height.value, props.reduced, said(props.selected, props.reduced, props.settings))}
      </div>
    )
  }
})
