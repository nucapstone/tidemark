import { smoothstep }                                    from '@tidemark/kit/drawing'
import { useSettled }                                    from '@tidemark/kit/motion'
import { useElementSize }                                from '@vueuse/core'
import { type PropType, computed, defineComponent, ref } from 'vue'

import { PACE, type Stage, moments } from '../../../lib/shared/heights/pace.ts'
import type * as pass                from '../../../lib/shared/heights/pass.ts'
import { binned, stacked }           from './bins.tsx'
import { framed }                    from './frame.ts'
import { cellsOn, disc }             from './map.tsx'
import { PARTS }                     from './parts.ts'

/**
 * The narrowest the drawing lays itself out for, in pixels.
 */
const NARROWEST = 320

/**
 * The drawing of one pass reduced, as wide as its plate: the pass's cells
 * around the gauge above the usable samples stacked in centimeter bins about
 * the height and its uncertainties. The reach ring glides to each new radius
 * on the smoothstep, and each sample a change takes or gives goes or comes at
 * the moment `moments` gives it, its bead flying between its cell and its bin.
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
    const plate     = ref<HTMLElement>()
    const { width } = useElementSize(plate, { height: 0, width: 640 })
    const bins      = computed(() => binned(props.selected.usable, moment.value.stage.height))
    const frame     = computed(() => framed(Math.max(NARROWEST, Math.round(width.value)), bins.value.tallest))
    const cells     = computed(() => cellsOn(frame.value))
    return () => (
      <div class={PARTS.plate()} ref={plate}>
        <svg
          aria-label={`The pass's samples around the gauge, those within ${(props.settings.radius / 1000).toFixed(2)} km `
          + 'that meet every condition stacked by height'}
          role='img'
          viewBox={`0 0 ${frame.value.width} ${frame.value.height}`}
        >
          {disc(frame.value, cells.value, moment.value.stage, reach.value, moment.value.waits)}
          {stacked(frame.value, bins.value, moment.value.stage, props.reduced, props.settings.reduction === 'clipped', moment.value.waits)}
        </svg>
      </div>
    )
  }
})
