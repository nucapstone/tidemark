import { type PropType, type VNode, defineComponent, h } from 'vue'

import { ICONED, LANED, LIGHTS } from '../../../../lib/shared/gauges/lanes/icons.ts'
import type { Stop }             from '../../../../lib/shared/gauges/lanes/route.ts'
import { askable }               from '../../../../lib/shared/gauges/lanes/situation.ts'
import * as steps                from '../../../../lib/shared/gauges/lanes/steps.ts'
import type { Reading }          from './reading.ts'

/**
 * A question's two answers down the right end of its card, the one taken
 * filled, and the other one a reader may press to take instead.
 */
function answers(stop: Stop, reading: Reading): VNode {
  return h('div', { class: 'tm-lanes-answers' }, [true, false].map(yes => {
    const taken = stop.yes === yes
    const tone  = `tm-lanes-${yes ? 'yes' : 'no'}`
    return h('button', {
      'aria-pressed' : taken,
      'class'        : ['tm-caps', 'tm-lanes-reply', tone, { 'tm-lanes-taken': taken }],
      'disabled'     : taken || !askable(stop.step),
      'onClick'      : () => { reading.take(stop.seat) },
      'type'         : 'button'
    }, yes ? 'YES' : 'NO')
  }))
}

/**
 * An icon drawn inline beside the words it heads, with a server's lights
 * where it carries them.
 */
const glyph = (d: string, lit = false): VNode => h('svg', {
  'aria-hidden' : 'true',
  'class'       : 'tm-lanes-glyph',
  'viewBox'     : '-8 -8 16 16'
}, [h('path', { d }), lit ? h('path', { class: 'tm-lanes-lights', d: LIGHTS }) : null])

/**
 * One step of the route under the name of its lane, as a card bordered in the
 * color of the answer that led the route into it, faded ahead of the step the
 * run has reached.
 */
function stopped(stop: Stop, index: number, reading: Reading): VNode {
  const step    = steps.STEPS[stop.step]
  const reached = reading.run.reached.value
  return h('li', {
    class : ['tm-lanes-stop', `tm-lanes-${step.kind}`, `tm-lanes-${reading.route.value.tone(stop.seat)}`, {
      'tm-lanes-ahead'   : index > reached,
      'tm-lanes-current' : index === reached
    }],
    key   : stop.seat
  }, [
    h('span', { class: ['tm-caps', 'tm-lanes-where', `tm-lanes-${step.where}`] }, [
      glyph(LANED[step.where]),
      steps.NAMED[step.where]
    ]),
    h('div', { class: 'tm-lanes-card' }, [
      glyph(ICONED[step.icon], step.icon === 'server'),
      h('span', { class: 'tm-lanes-said' }, steps.pieces(step.lines.join(' ')).map(piece =>
        piece.code ? h('code', {}, piece.text) : piece.text)),
      step.kind === 'ask' ? answers(stop, reading) : null
    ])
  ])
}

/**
 * The route alone as one column, for a column too narrow to read the lanes
 * in, each step under the name of the lane its work happens in.
 */
export const RouteSpine = defineComponent({
  name  : 'RouteSpine',
  props : { reading: { required: true, type: Object as PropType<Reading> } },

  setup(props) {
    return () => h('ol', { class: 'tm-lanes-spine' }, props.reading.route.value.stops.map((stop, index) =>
      stopped(stop, index, props.reading)))
  }
})
