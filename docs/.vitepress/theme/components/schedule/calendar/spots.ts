import { useElementSize }                                   from '@vueuse/core'
import { type PropType, type VNode, defineComponent, h, ref } from 'vue'

import * as calendar  from '../../../../lib/shared/schedule/calendar.ts'
import * as schedule  from '../../../../lib/shared/schedule/schedule.ts'

/**
 * What a chip reads from the axis and hands back to it, meaning the pass lit
 * and the pass held lit, and the moves that light a pass or press one.
 */
interface Holding {
  light   : (pass?: number) => void
  press   : (pass: number) => void
  lit?    : number
  pinned? : number
}

/**
 * The swath's far edge in kilometers, as the axis names it.
 */
const EDGE = schedule.SWATH.outer / 1000

/**
 * One pass's chip on the axis, its number and the way it flew, standing on a
 * stem down to the point on the axis where the gauge sits, which lights the
 * pass under the pointer or the focus and holds it lit once pressed.
 */
function chip(spot: calendar.Spot, held: Holding): VNode {
  const pass  = schedule.PASSES.get(spot.side.pass_number)!
  const gap   = !schedule.covering(spot.side)
  const hot   = held.lit === pass.number
  const place = { '--tm-spots-lane': spot.lane, 'left': `${(spot.at * 100).toFixed(2)}%` }
  return h('div', { class: ['tm-spots-spot', { 'tm-spots-gap': gap, 'tm-spots-hot': hot }], style: place }, [
    h('button', {
      'aria-label'     : `Pass ${pass.number}, ${schedule.northbound(pass) ? 'northbound' : 'southbound'}`,
      'aria-pressed'   : held.pinned === pass.number,
      'class'          : 'tm-spots-chip',
      'onBlur'         : () => { held.light() },
      'onClick'        : () => { held.press(pass.number) },
      'onFocus'        : () => { held.light(pass.number) },
      'onPointerenter' : () => { held.light(pass.number) },
      'onPointerleave' : () => { held.light() },
      'type'           : 'button'
    }, [
      String(pass.number),
      h('svg', { 'aria-hidden': 'true', 'class': 'tm-spots-arrow', 'viewBox': '0 0 12 12' }, [
        h('path', { d: 'M6 1.2 9.6 10.4 6 8.2 2.4 10.4Z', transform: `rotate(${pass.heading} 6 6)` })
      ])
    ]),
    h('i', { class: 'tm-spots-stem' })
  ])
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
    const inner     = `${(schedule.SWATH.inner / schedule.SWATH.outer * 50).toFixed(3)}%`
    return () => {
      const held: Holding = {
        light  : (pass?: number) => { emit('light', pass) },
        lit    : props.lit,
        pinned : props.pinned,
        press  : (pass: number) => { emit('press', pass) }
      }
      return h('div', { class: ['tm-spots', { 'tm-spots-focus': props.lit !== undefined }] }, [
        h('span', { class: 'tm-caps tm-spots-heading' }, 'Across the swath'),
        h('div', { class: 'tm-spots-stage', ref: stage, style: { '--tm-spots-inner': inner } }, [
          h('i', { class: 'tm-spots-axis' }),
          ...calendar.spotted(props.sides, width.value).map(spot => chip(spot, held))
        ]),
        h('div', { 'aria-hidden': 'true', 'class': 'tm-caps tm-spots-ends' }, [
          h('span', {}, `${EDGE} km left of flight`),
          h('span', {}, 'Track'),
          h('span', {}, `${EDGE} km right of flight`)
        ])
      ])
    }
  }
})
