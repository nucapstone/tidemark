import { useElementSize, useElementVisibility, whenever }                       from '@vueuse/core'
import { type SlotsType, type VNode, computed, defineComponent, h, ref, watch } from 'vue'

import { Course }                  from '../../../../lib/shared/gauges/lanes/course.ts'
import { LANES }                   from '../../../../lib/shared/gauges/lanes/schemas.ts'
import { aroundTable, everyValue } from '../../../controls/values.ts'
import { usePinned }               from '../../../pinning.ts'
import { LanesPlate }              from './plate.ts'
import { Reading }                 from './reading.ts'
import { RouteSpine }              from './spine.ts'
import { RouteStrip }              from './strip.ts'

/**
 * What the drawing's lines stand for, a line in the color of each answer and
 * the dashed line of a branch the route does not take.
 */
const key = (): VNode => h('div', { class: 'tm-caps tm-lanes-key' }, [
  h('span', { class: 'tm-lanes-yes' }, [h('i', { class: 'tm-lanes-swatch' }), 'Yes']),
  h('span', { class: 'tm-lanes-no' }, [h('i', { class: 'tm-lanes-swatch' }), 'No']),
  h('span', { class: 'tm-lanes-off' }, [h('i', { class: 'tm-lanes-swatch' }), 'Not taken'])
])

/**
 * Every step `tidemark fetch gauges` can take for one gauge, drawn in three
 * lanes, what sits on disk, what the fetch decides, and what it asks the
 * ERDDAP, with the route an everyday rerun takes drawn in and every other
 * branch dashed. Each question is asked so the everyday answer is a yes, and
 * pressing the other answer takes the route it leads to, which the dot plays
 * from that question on. A strip above the drawing scrubs the dot down the
 * route and plays it, and stays pinned beneath the site's own bars with the
 * key as the drawing scrolls past. A column too narrow to read the lanes in
 * lists the route alone. The widget stands where the section's table stands,
 * between the section's words before it and after it, with the table folded
 * shut beneath it.
 */
export const FetchLanes = defineComponent({
  name  : 'FetchLanes',
  slots : Object as SlotsType<{ default?: () => VNode[] }>,

  setup(_, { slots }) {
    const reading   = new Reading()
    const frame     = ref<HTMLElement>()
    const pinned    = ref<HTMLElement>()
    const pin       = usePinned(pinned)
    const seen      = useElementVisibility(frame, { threshold: 0.2 })
    const { width } = useElementSize(frame)
    const listed    = computed(() => width.value > 0 && width.value < LANES.narrow)
    whenever(seen, reading.see, { once: true })
    watch([listed, reading.route], ([alone, route]) => {
      if (alone) reading.laid(Course.even(route, LANES.run.step))
    })

    return () => {
      const { after, before, table } = aroundTable(slots.default)
      return h('div', { class: 'tm-lanes' }, [
        ...before,
        h('div', { class: 'tm-lanes-frame', ref: frame }, [
          h('div', {
            class : ['tm-lanes-pinned', { 'tm-lanes-stuck': pin.stuck.value }],
            ref   : pinned,
            style : { top: `${pin.top.value}px` }
          }, [
            h('div', { class: 'tm-lanes-bar' }, [
              key(),
              h('button', {
                class   : 'tm-caps tm-lanes-reset',
                onClick : reading.reset,
                style   : { visibility: reading.situation.value.everyday ? 'hidden' : 'visible' },
                type    : 'button'
              }, 'Reset answers')
            ]),
            h(RouteStrip, { reading })
          ]),
          listed.value
            ? h(RouteSpine, { reading })
            : h('div', { class: 'tm-lanes-stage' }, [h(LanesPlate, { reading })])
        ]),
        everyValue(table),
        ...after
      ])
    }
  }
})
