import { reaching } from '@tidemark/kit/chrome'
import { flag }     from '@tidemark/kit/drawing'
import { tv }       from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent, ref, watch } from 'vue'

import { type Held, PLAN }             from '../../../../lib/shared/gauges/lanes/plan.ts'
import { WHERE }                       from '../../../../lib/shared/gauges/lanes/steps.ts'
import { bands, edges, heads, linked } from './ground.tsx'
import type { Reading }                from './reading.ts'
import { seated }                      from './seat.tsx'
import { LanesTrace }                  from './trace.tsx'

/**
 * The parts of the plate: the drawing, which scales to the column it sits in
 * so a box and the words inside it grow together, and the band laid across
 * the row a reader holds, which follows the row they move to and fades away
 * once they hold no box.
 */
const PARTS = tv({
  slots: {
    plate : 'block h-auto w-full overflow-visible',
    row   : 'pointer-events-none veil-ink/5 motion-safe:transition-all motion-safe:duration-settle'
  },

  variants: {
    on: { false: { row: 'opacity-0' }, true: { row: 'opacity-100' } }
  }
})

/**
 * The plate itself, its bands and its lanes' heads under the band of the row
 * a reader holds, then every link, every seat, and the route traced over
 * them, each link and seat the route takes drawn after the ones it leaves out.
 *
 * Args:
 *   on      : What the plate does with the pointer, the focus, and the keys.
 *   reading : What the lanes show at this moment.
 *   row     : The line of the row a reader holds or last held.
 */
function drawing(on: Record<string, (event: never) => void>, reading: Reading, row: number): VNode {
  const { lanes }        = PLAN
  const now              = reading.held.value
  const { links, seats } = PLAN.order(reading.route.value)
  return (
    <svg
      aria-label='Every step the fetch can take for one gauge, in the lane where its work happens, with the route this gauge takes drawn in'
      class={PARTS().plate()}
      data-focus={flag(Boolean(reading.lit.value))}
      data-plate=''
      role='group'
      viewBox={`0 0 ${lanes.width} ${PLAN.height}`}
      {...on}
    >
      <defs>{edges()}</defs>
      {bands()}
      {heads()}
      <rect
        class={PARTS({ on: Boolean(now && 'seat' in now) }).row()}
        data-row=''
        height={lanes.rows.pitch}
        style={{ transform: `translateY(${row - lanes.rows.pitch / 2}px)` }}
        width={lanes.width}
        x={0}
        y={0}
      />
      <g>{links.map(link => linked(link, reading))}</g>
      <g>{seats.map(seat => seated(seat, reading))}</g>
      <LanesTrace reading={reading} />
    </svg>
  )
}

/**
 * What a reader's pointer or focus has fallen on, as a lane's head, an answer
 * of a question, a step's box, or nothing.
 */
function held(event: Event): Held | undefined {
  const lane   = WHERE.find(where => where === reaching(event.target, 'lane')?.dataset.lane)
  const seat   = reaching(event.target, 'seat')?.dataset.seat
  const answer = reaching(event.target, 'answer')?.dataset.answer
  if (lane) return { lane }
  return seat ? { seat, yes: answer === undefined ? undefined : answer === 'yes' } : undefined
}

/**
 * Every step the fetch can take for one gauge, each in the lane where its work
 * happens, with the route this gauge takes drawn in and every other branch
 * dashed.
 *
 * Holding a box lights it and every step it links to, holding an answer
 * lights the route it leads to, and holding a lane's head lights its lane.
 * Pressing an answer the route has not taken, or keying Enter or Space on it,
 * takes it.
 */
export const LanesPlate = defineComponent({
  name  : 'LanesPlate',
  props : { reading: { required: true, type: Object as PropType<Reading> } },

  setup(props) {
    const row   = ref(0)
    const reach = (event: Event): void => { props.reading.hold(held(event)) }
    const leave = (): void => { props.reading.hold() }
    const take  = (event: Event): void => {
      const seat = reaching(event.target, 'takes') && reaching(event.target, 'seat')?.dataset.seat
      if (!seat) return
      event.preventDefault()
      props.reading.take(seat)
    }
    const keyed = (event: KeyboardEvent): void => {
      if (event.key === 'Enter' || event.key === ' ') take(event)
    }
    watch(props.reading.held, now => {
      if (now && 'seat' in now) row.value = PLAN.seats.get(now.seat)!.y
    })

    const on    = {
      onClick        : take,
      onFocusin      : reach,
      onFocusout     : leave,
      onKeydown      : keyed,
      onPointerleave : leave,
      onPointermove  : reach
    }
    return () => drawing(on, props.reading, row.value)
  }
})
