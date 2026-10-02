import { type PropType, type VNode, computed, defineComponent, h, mergeProps, ref } from 'vue'

import { type Stop, toneOf } from '../../../../lib/shared/gauges/lanes/route.ts'
import { STEPS, spoken }     from '../../../../lib/shared/gauges/lanes/steps.ts'
import { Grip, leftAt }      from '../../../controls/grip.ts'
import { markKey }          from '../../../controls/key.ts'
import type { Reading }      from './reading.ts'

/**
 * What the drawing's lines stand for, a line in the color of each answer and
 * the dashed line of a branch the route does not take, stacked at the end of
 * the bar that stays in view while the drawing scrolls past.
 */
export const lanesKey = (): VNode => markKey('tm-lanes-key', [
  { ink: 'var(--tm-lanes-yes)', mark: h('i', { class: 'tm-lanes-swatch tm-lanes-swatch-yes' }), name: 'Yes' },
  { ink: 'var(--tm-lanes-no-words)', mark: h('i', { class: 'tm-lanes-swatch tm-lanes-swatch-no' }), name: 'No' },
  { ink: 'var(--vp-c-text-2)', mark: h('i', { class: 'tm-lanes-swatch tm-lanes-swatch-off' }), name: 'Not taken' }
])

/**
 * One mark on the strip for each step of the route, a diamond in the color of
 * the answer a question gives, and a tick for every other step, taller where
 * the step asks the ERDDAP.
 */
function tick(stop: Stop, share: number): VNode {
  const step = STEPS[stop.step]
  const asks = step.kind === 'ask'
  const kind = asks ? ['tm-lanes-diamond', `tm-lanes-${toneOf(stop.yes)}`] : `tm-lanes-${step.where}`
  return h('i', { class: ['tm-lanes-tick', kind], key: stop.seat, style: { left: leftAt(share) } })
}

/**
 * The route as one strip above the drawing, a mark for each step it takes and
 * a window over the step the dot stands at, which a reader drags, presses the
 * strip to move, or steps with the keys, beside the button that plays the dot
 * down the route, pauses it, and plays it again once it has landed.
 */
export const RouteStrip = defineComponent({
  name  : 'RouteStrip',
  props : { reading: { required: true, type: Object as PropType<Reading> } },

  setup(props) {
    const { run } = props.reading
    const track   = ref<HTMLElement>()
    const last    = (): number => Math.max(props.reading.route.value.stops.length - 1, 1)
    const step    = computed({
      get : () => run.step.value,
      set : to => { run.seek(grip.sweeping.value ? Math.round(to) : to, grip.sweeping.value) }
    })
    const grip = new Grip(step, {
      label : 'The step of the route the dot stands at',
      min   : 0,
      step  : 1,

      get max() {
        return last()
      },

      fromPointer: event => {
        const box = track.value!.getBoundingClientRect()
        return (event.clientX - box.left) / (box.width || 1) * last()
      },

      valueText: at => {
        const { stops } = props.reading.route.value
        const stop      = stops[Math.round(at)]
        return stop ? `Step ${Math.round(at) + 1} of ${stops.length}, ${spoken(stop.step)}` : ''
      }
    })

    return () => {
      const { stops } = props.reading.route.value
      const label     = run.playing.value ? 'Pause' : run.landed ? 'Replay' : 'Play'
      return h('div', { class: 'tm-lanes-strip' }, [
        h('button', { class: 'tm-caps tm-lanes-play', onClick: run.toggle, type: 'button' }, label),
        h('div', mergeProps(grip.track, { class: 'tm-lanes-track', ref: track }), [
          h('i', { class: 'tm-lanes-rail' }),
          ...stops.map((stop, index) => tick(stop, index / last())),
          h('div', mergeProps(grip.slider, {
            class : ['tm-lanes-window', { 'tm-lanes-dragged': grip.dragging.value }],
            style : { left: leftAt(step.value / last()) }
          }))
        ]),
        h('span', { 'aria-hidden': 'true', 'class': 'tm-caps tm-lanes-count' },
          `Step ${Math.round(step.value) + 1} of ${stops.length}`)
      ])
    }
  }
})
