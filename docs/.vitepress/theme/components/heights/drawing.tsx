import { flag }                                                   from '@tidemark/kit/drawing'
import { type PropType, type VNode, computed, defineComponent } from 'vue'

import * as pass              from '../../../lib/shared/heights/pass.ts'
import { binned, stacked }    from './bins.tsx'
import { type Frame, framed } from './frame.ts'
import { cellsOn, disc }      from './map.tsx'
import { PARTS }              from './parts.ts'
import type { Reading }       from './reading.ts'

/**
 * A height above the ellipsoid in meters to three places, its minus sign set
 * as one.
 */
const meters = (height: number): string => `${height.toFixed(3).replace('-', '−')} m`

/**
 * The readout in its slot on the drawing, the height as one figure gliding
 * from the last, or the words that the pass gives none, over a hairline rule
 * and the bootstrap's reach beneath it, held busy for a screen reader until
 * the figure lands on the height.
 */
function readout(frame: Frame, shown: number, reduced: pass.Reduced | null): VNode {
  const [x, y] = frame.read
  return (
    <div
      aria-busy={reduced !== null && shown !== reduced.height}
      aria-live='polite'
      class={PARTS.readout()}
      data-beside={flag(frame.side)}
      data-zoom='reading'
      style={{ left: `${x}px`, top: `${y}px`, width: `${frame.reads}px` }}
    >
      <p class={PARTS.figure()}>{reduced ? meters(shown) : 'No height'}</p>
      <p class={PARTS.margin()}>{reduced ? `±${pass.centimeters(reduced.bootstrap)}` : ''}</p>
    </div>
  )
}

/**
 * The drawing of one pass reduced, laid out `width` pixels across: the pass's cells
 * around the gauge beside, or above on a narrow plate, the height read out
 * over the usable samples stacked in centimeter bins about it, with its
 * uncertainties across the foot, all as `reading` reads them. The reach
 * ring and the height's figure glide as the reading's do, and each sample a
 * change takes or gives goes or comes at its moment, its bead flying between
 * its cell and its bin, while a newly picked gauge's pass lands whole, in the
 * bins that gauge stacks in.
 */
export const PassDrawing = defineComponent({
  name  : 'PassDrawing',
  props : {
    reading : { required: true, type: Object as PropType<Reading> },
    width   : { required: true, type: Number }
  },

  setup(props) {
    const bins = computed(() => {
      const { moment, reach, selected } = props.reading
      return binned(selected.value.usable, moment.value.stage.height, reach.value.reach, reach.value.size)
    })
    const frame = computed(() => framed(props.width, bins.value.tallest, props.reading.reach.value))
    const cells = computed(() => cellsOn(frame.value, props.reading.gauged.value))
    return () => {
      const { gauged, moment, reduced, ring, settled, shown } = props.reading
      const { stage, waits } = moment.value
      return (
        <div class={PARTS.plate()}>
          <svg
            class={PARTS.sheet()}
            aria-label={`The pass's samples around the gauge, those within ${(settled.value.radius / 1000).toFixed(2)} km `
            + 'that meet every condition stacked by height'}
            role='img'
            viewBox={`0 0 ${frame.value.width} ${frame.value.height}`}
          >
            {disc(frame.value, cells.value, stage, ring.value, waits, gauged.value)}
            {stacked(frame.value, bins.value, stage, reduced.value, settled.value.reduction === 'clipped', waits, gauged.value)}
          </svg>
          {readout(frame.value, shown.value, reduced.value)}
        </div>
      )
    }
  }
})
