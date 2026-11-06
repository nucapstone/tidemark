import { type VNode, computed, defineComponent, useId } from 'vue'

import { SETTINGS } from '../../../../lib/shared/schedule/swath.ts'
import { LOOK, useColumn } from '../../../shared/drawn.tsx'
import { PLATE } from '../common/plate.tsx'
import { REAL, coastOf, useCoast } from './coast.tsx'
import { useControls } from './controls.tsx'
import { lanesOf } from './lanes.tsx'
import { useMoves } from './moves.tsx'
import { strips } from './settings.tsx'

/**
 * The known shape across a swath, the coast with each pass's half swaths
 * tinted by the error the shape sets there and the four settings folded into
 * the drawing's foot, each on one line, its switch and then its slider, over
 * one lane per gauge on the pass reading the error where that gauge sits.
 */
export const SwathShape = defineComponent({
  name: 'SwathShape',

  setup() {
    const { across, box } = useColumn()
    const wide     = computed(() => across.value >= 560)
    const columns  = computed(() => wide.value ? 2 : 1)
    const cell     = computed(() => (across.value - 24 - (columns.value - 1) * 24) / columns.value)
    const foot     = computed(() => 16 + (4 / columns.value) * 44 + (4 / columns.value - 1) * 4)
    const tall     = computed(() => wide.value ? 500 : 480)
    const coast    = useCoast(across, { foot, tall })
    const moves    = useMoves(coast)
    const controls = useControls(coast, moves)
    const id       = useId()

    return (): VNode => (
      <figure class={PLATE.base()} ref={box}>
        <div class='relative min-w-0'>
          {coastOf(coast, across.value, zoom => strips(coast, zoom, id, moves.switched.paint))}
          <div
            class='tr absolute inset-x-1 bottom-1 grid gap-x-24 gap-y-4 rounded-b-8 border-t border-rule bg-raised/90 px-12 py-8 backdrop-blur-sm'
            style={{ gridTemplateColumns: `repeat(${columns.value}, minmax(0, 1fr))`, height: `${foot.value}px` }}
          >
            {SETTINGS.map(setting => controls.line(setting, cell.value))}
          </div>
        </div>
        <div class='grid gap-6'>
          {moves.readout()}
          {lanesOf(coast, moves, across.value, 168)}
        </div>
        <p class={LOOK.sketch()}>{`One lane per gauge on the pass, from the swath’s left edge to its right, the dot its error now and the bar its change on the last move. ${REAL}`}</p>
      </figure>
    )
  }
})
