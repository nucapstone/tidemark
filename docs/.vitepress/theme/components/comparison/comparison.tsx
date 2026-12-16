import { everyValue }               from '@tidemark/kit/chrome'
import { useElementSize }           from '@vueuse/core'
import { defineComponent, ref }     from 'vue'

import { LOOK }               from '../../shared/drawn.tsx'
import { coastCard, tableOf } from './coast.tsx'
import { goalPick, leadOf }   from './columns.tsx'
import { orderingsCard }      from './orderings.tsx'
import { useTake }            from './picked.ts'
import { timeCard }           from './time.tsx'

/**
 * The room between two cards, and the room a card's padding and hairline take
 * from its drawing, in pixels.
 */
const GAP   = 18
const INSET = 30

/**
 * How many passes each target needs before its median is known to within a
 * goal: a card of each target's passes as a column under the goal's choice,
 * the picked target's median and interval after each pass in time order, the
 * same passes in sixty random orders as beads, and beneath, the coast, whose
 * pins pick a target, with every value folded shut beneath. At 1100 pixels the
 * columns stand over the orderings beside the time order, which fills their
 * height, and below that the three stack.
 */
export const PassesNeeded = defineComponent({
  name: 'PassesNeeded',
  setup() {
    const take = useTake()
    const pick = goalPick()
    const fill = ref<HTMLElement>()
    const { height } = useElementSize(fill)
    return () => {
      const { narrow, wide } = take
      const across = take.across.value
      const colW   = wide.value ? Math.floor((across - GAP) * 0.4) : across
      const plotW  = wide.value ? across - GAP - colW : across
      const stand  = (area: string): Record<string, string> => wide.value ? { gridArea: area } : {}
      const target = take.picked.target.value
      const goal   = pick.goal.value
      const lead   = leadOf(take, pick, { field: narrow.value ? 170 : 200, width: colW - INSET })
      const time   = timeCard(target, { fill, goal, height: height.value, narrow: narrow.value, wide: wide.value, width: plotW - INSET })
      const orders = orderingsCard(target, { goal, narrow: narrow.value, width: colW - INSET })
      const coast  = coastCard(take, { narrow: narrow.value, width: across - INSET })
      return (
        <div class={LOOK.base()} data-visual='comparison' ref={take.box}>
          <div
            class='grid gap-18'
            style={wide.value
              ? { gridTemplateAreas: '"lead plot" "orders plot" "coast coast"', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)' }
              : undefined}
          >
            <div class='grid min-w-0' style={stand('lead')}>{lead}</div>
            <div class='grid min-w-0' style={stand('plot')}>{time}</div>
            <div class='grid min-w-0' style={stand('orders')}>{orders}</div>
            <div class='grid min-w-0' style={stand('coast')}>{coast}</div>
          </div>
          {everyValue(tableOf)}
        </div>
      )
    }
  }
})
