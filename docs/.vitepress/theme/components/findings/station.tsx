import { useElementSize } from '@vueuse/core'
import * as vue           from 'vue'

import { mostAt }                 from '../../../lib/shared/findings/paper.ts'
import { Dials }                  from './dials.tsx'
import * as picked                from './picked.tsx'
import type { Reading }           from './reading.ts'
import { Recorder }               from './recorder.tsx'
import { RouteAcross, RouteDown } from './route.tsx'

/**
 * The route column each wide layout sets beside the rest, the gap between them,
 * and the height it takes until the rest has been measured, in pixels.
 */
const COLUMN = { desk: 204, gap: 18, tablet: 176, tall: 640 } as const

/**
 * A reading set out down a narrow column, the stations across its top.
 */
export const Narrow: vue.FunctionalComponent<{ reading: Reading }> = ({ reading }) => {
  const { modes, station, stations, width } = reading
  return (
    <>
      <RouteAcross choice={stations} station={station.value} width={width.value} />
      <picked.Heading station={station.value} />
      <picked.Motion modes={modes} />
      <Dials reading={reading} width={width.value} />
      <Recorder compact reading={reading} width={width.value} />
      <picked.Readout reading={reading} />
    </>
  )
}

/**
 * A reading set out across a wide column, the stations down its left as tall as
 * the rest, the one picked tied to the recorder's line at its largest miss.
 */
export const Wide = vue.defineComponent({
  name  : 'Wide',
  props : { reading: { required: true, type: Object as vue.PropType<Reading> } },

  setup({ reading }) {
    const { modes, station, stations, tier, width } = reading

    const paper = vue.ref<HTMLElement>()
    const rest  = vue.ref<HTMLElement>()
    const tall  = useElementSize(rest).height
    const top   = vue.ref(0)
    vue.watch([tall, tier], () => { top.value = paper.value?.offsetTop ?? 0 }, { flush: 'post' })

    return () => {
      const compact = tier.value !== 'desk'
      const column  = COLUMN[compact ? 'tablet' : 'desk']
      const across  = width.value - column - COLUMN.gap
      const tie     = [column + COLUMN.gap - 4, top.value + mostAt(compact, station.value)] as const
      return (
        <div class='flex gap-x-18'>
          <RouteDown
            choice={stations}
            station={station.value}
            tall={tall.value || COLUMN.tall}
            tie={top.value > 0 ? tie : undefined}
            width={column}
          />
          <div class='relative grid min-w-0 flex-1 content-start gap-12 self-start' ref={rest}>
            <div class='flex flex-wrap items-end justify-between gap-x-18 gap-y-8'>
              <picked.Heading station={station.value} />
              <picked.Motion modes={modes} />
            </div>
            <Dials reading={reading} width={across} />
            <div ref={paper}><Recorder compact={compact} reading={reading} width={across} /></div>
            <picked.Readout reading={reading} />
          </div>
        </div>
      )
    }
  }
})
