import { WORDS, aroundTable, everyValue, usePinned } from '@tidemark/kit/chrome'
import { useElementSize, useElementVisibility, whenever } from '@vueuse/core'
import { tv }                                        from 'tailwind-variants/lite'
import { computed, defineComponent, ref, watch }     from 'vue'

import { Course }               from '../../../../lib/shared/gauges/lanes/course.ts'
import { LANES }                from '../../../../lib/shared/gauges/lanes/schemas.ts'
import { LanesPlate }           from './plate.tsx'
import { Reading }              from './reading.ts'
import { RouteSpine }           from './spine.tsx'
import { RouteStrip, lanesKey } from './strip.tsx'

/**
 * The parts of the lanes: a raised frame holding the drawing, whose bar of
 * the key and the strip stays in view beneath the site's own bars while the
 * drawing scrolls past, taking a shadow and squaring its corners once it has
 * stuck, and the button that resets every answer, kept in its place and
 * hidden while the answers stand as the everyday rerun gives them.
 */
const PARTS = tv({
  slots: {
    bar    : 'flex flex-wrap items-center justify-between gap-x-16 gap-y-10 px-14 pt-12 pb-6',
    frame  : 'rounded-8 border border-rule bg-raised',
    pinned : 'sticky z-5 bg-raised motion-safe:transition-all',
    reset  : 'tm-caps cursor-pointer border-0 bg-transparent px-2 py-4 text-link hover:underline',
    stage  : 'px-10 pb-10'
  },

  variants: {
    everyday : { true: { reset: 'invisible' } },
    stuck    : { false: { pinned: 'rounded-t-8' }, true: { pinned: 'rounded-none shadow-stuck' } }
  }
})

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
  slots : WORDS,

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
      const parts                    = PARTS({ everyday: reading.situation.value.everyday, stuck: pin.stuck.value })
      return (
        <div data-lanes=''>
          {before}
          <div class={parts.frame()} data-frame='' ref={frame}>
            <div class={parts.pinned()} ref={pinned} style={{ top: `${pin.top.value}px` }}>
              <div class={parts.bar()}>
                <button class={parts.reset()} data-reset='' onClick={reading.reset} type='button'>Reset answers</button>
                {lanesKey()}
              </div>
              <RouteStrip reading={reading} />
            </div>
            {listed.value ? <RouteSpine reading={reading} /> : <div class={parts.stage()}><LanesPlate reading={reading} /></div>}
          </div>
          {everyValue(table)}
          {after}
        </div>
      )
    }
  }
})
