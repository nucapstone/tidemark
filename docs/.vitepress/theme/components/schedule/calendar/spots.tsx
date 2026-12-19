import { ToggleGroup, leftAt } from '@tidemark/kit/controls'
import { useElementSize }        from '@vueuse/core'
import { tv }                    from 'tailwind-variants/lite'
import { type PropType, type VNode, computed, defineComponent, mergeProps, ref } from 'vue'

import * as calendar from '../../../../lib/shared/schedule/calendar.ts'
import * as schedule from '../../../../lib/shared/schedule/schedule.ts'
import { arrowOf }    from '../common/arrow.tsx'

/**
 * What a chip reads from the axis and hands back to it, meaning the pass lit
 * and the pass held lit, and the moves that light a pass or press one.
 */
interface Holding {
  light   : (pass?: number) => void
  lit?    : number
  toggles : ToggleGroup
}

/**
 * The swath's far edge in kilometers, as the axis names it.
 */
const EDGE = schedule.SWATH.outer / 1000

/**
 * The parts of the axis across the swath. The axis hatches the gap beneath
 * the satellite down its middle and washes each half swath either side of it
 * in Apricot over a rule. Each pass stands a chip on a stem over the point
 * where the gauge sits off its track, on a second lane where two chips would
 * otherwise overlap, the chip bordered in Apricot under the pointer and while
 * its pass is lit, and washed and ringed once pressed. A pass leaving the
 * gauge in its gap takes the muted gray and a broken stem, and while a pass is
 * lit every other one fades.
 */
const PARTS = tv({
  slots: {
    ends    : 'mt-4 flex justify-between caps text-8.96 whitespace-nowrap text-quiet',
    heading : 'mb-8 block caps text-quiet',
    spots   : 'border-t border-rule px-14 py-12',
    stage   : 'relative h-72',

    arrow : '',
    axis  : [
      'absolute inset-x-0 top-57 h-7 gapped-muted-shown/60',
      'before:absolute before:inset-y-0 before:left-0 before:w-portion before:border-b-1.5 before:border-apricot-shown',
      'before:raised-apricot-shown/12 after:absolute after:inset-y-0 after:right-0 after:w-portion after:border-b-1.5',
      'after:border-apricot-shown after:raised-apricot-shown/12'
    ],
    chip: [
      'inline-flex h-24 cursor-pointer items-center gap-5 rounded-pill border bg-raised px-10 font-numerals text-9.92',
      'leading-normal font-500 tracking-0.04 text-ink aria-pressed:raised-apricot-shown/16 aria-pressed:inset-ring-1',
      'focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:inset-ring-apricot-shown',
      'focus-visible:outline-link motion-safe:transition motion-safe:duration-hover'
    ],
    spot : 'absolute flex -translate-x-1/2 flex-col items-center motion-safe:transition-opacity motion-safe:duration-fade',
    stem : 'relative w-1 after:absolute after:-bottom-3.5 after:-left-3 after:size-7 after:rounded-pill after:ring-1.5 after:ring-raised'
  },

  variants: {
    dim  : { true: { spot: 'opacity-20' } },
    lane : { 0: { spot: 'top-0', stem: 'h-40' }, 1: { spot: 'top-26', stem: 'h-14' } },

    gap: {
      false : { arrow: 'fill-apricot-shown', stem: 'wash-apricot-shown/70 after:bg-apricot-shown' },
      true  : { arrow: 'fill-muted-shown', stem: 'stitched-muted-shown after:bg-muted-shown' }
    },

    hot: {
      false : { chip: 'border-rule hover:border-apricot-shown aria-pressed:border-apricot-shown' },
      true  : { chip: 'border-apricot-shown' }
    }
  }
})

/**
 * One pass's chip on the axis, its number and the way it flew, standing on a
 * stem down to the point on the axis where the gauge sits, which lights the
 * pass under the pointer or the focus and holds it lit once pressed.
 */
function chip(spot: calendar.Spot, held: Holding): VNode {
  const pass  = schedule.PASSES.get(spot.side.pass_number)!
  const gap   = !schedule.covering(spot.side)
  const hot   = held.lit === pass.number
  const parts = PARTS({ dim: held.lit !== undefined && !hot, gap, hot, lane: spot.lane as 0 | 1 })
  return (
    <div class={parts.spot()} style={{ left: leftAt(spot.at) }}>
      <button
        {...mergeProps(held.toggles.item(String(pass.number)), {
          'aria-label'   : `Pass ${pass.number}, ${schedule.northbound(pass) ? 'northbound' : 'southbound'}`,
          class          : parts.chip(),
          onBlur         : () => { held.light() },
          onFocus        : () => { held.light(pass.number) },
          onPointerenter : () => { held.light(pass.number) },
          onPointerleave : () => { held.light() }
        })}
      >
        {String(pass.number)}
        {arrowOf(pass, parts.arrow())}
      </button>
      <i class={parts.stem()} />
    </div>
  )
}

/**
 * Where the gauge sits across the swath of every pass near it, drawn as an
 * axis from the swath's far left edge to its far right one with the gap
 * beneath the satellite hatched down its middle, and a chip for each pass
 * standing over the point where the gauge sits off its track. A pass pointed
 * at is written back as `light` and a pass pressed as `press`.
 */
export const SwathSpots = defineComponent({
  emits : ['light', 'press'],
  name  : 'SwathSpots',
  props : {
    lit    : { default: undefined, type: Number },
    pinned : { default: undefined, type: Number },
    sides  : { required: true, type: Array as PropType<readonly schedule.Side[]> }
  },

  setup(props, { emit }) {
    const stage     = ref<HTMLElement>()
    const { width } = useElementSize(stage)
    const half      = leftAt((1 - schedule.SWATH.inner / schedule.SWATH.outer) / 2)
    const parts     = PARTS()
    const toggles   = new ToggleGroup(computed({
      get : () => props.pinned === undefined ? [] : [String(props.pinned)],
      set : next => {
        const picked = next[0] === undefined ? props.pinned : Number(next[0])
        if (picked !== undefined) emit('press', picked)
      }
    }), { deselectable: true, multiple: false })
    return () => {
      const held: Holding = {
        light   : (pass?: number) => { emit('light', pass) },
        lit     : props.lit,
        toggles : toggles
      }
      return (
        <div class={parts.spots()}>
          <span class={parts.heading()}>Across the swath</span>
          <div {...toggles.root} aria-label='Passes across the swath' class={parts.stage()} ref={stage}>
            <i class={parts.axis()} style={{ '--tm-portion': half }} />
            {calendar.spotted(props.sides, width.value).map(spot => chip(spot, held))}
          </div>
          <div aria-hidden='true' class={parts.ends()}>
            <span>{`${EDGE} km left of flight`}</span>
            <span>Track</span>
            <span>{`${EDGE} km right of flight`}</span>
          </div>
        </div>
      )
    }
  }
})
