import { type PropType, type VNode, defineComponent, h, ref, watch } from 'vue'

import { coded }                 from '../../../../lib/shared/common/coded.ts'
import { ICONED, LANED, LIGHTS } from '../../../../lib/shared/gauges/lanes/icons.ts'
import { type Held, PLAN }       from '../../../../lib/shared/gauges/lanes/plan.ts'
import type { Cap, Seat }        from '../../../../lib/shared/gauges/lanes/seat.ts'
import { askable }               from '../../../../lib/shared/gauges/lanes/situation.ts'
import * as steps                from '../../../../lib/shared/gauges/lanes/steps.ts'
import { reaching }              from '../../../controls/reaching.ts'
import type { Reading }          from './reading.ts'
import { LanesTrace }            from './trace.ts'

const TONES = ['yes', 'no'] as const

/**
 * The bands the two outer lanes sit on, the one on disk and the one at the
 * ERDDAP.
 */
function bands(): VNode[] {
  const { across, band, box } = PLAN.lanes
  return (['disk', 'erddap'] as const).map(where => h('rect', {
    class  : ['tm-lanes-band', `tm-lanes-${where}`],
    height : PLAN.height - band.inset * 2,
    rx     : box.round,
    width  : band.half * 2,
    x      : across[where] - band.half,
    y      : band.inset
  }))
}

/**
 * One answer down the right end of a question, which the reader takes where
 * the question stands on the route and a reader may answer it, and whose title
 * names the step it leads to.
 */
function capped(seat: Seat, cap: Cap, reading: Reading): VNode {
  const answer = reading.route.value.answer(seat.key)
  const on     = answer !== undefined
  const taken  = on && answer === cap.yes
  const takes  = on && !taken && askable(seat.step)
  const word   = cap.yes ? 'Yes' : 'No'
  const asked  = `“${steps.spoken(seat.step)}”`
  const said   = taken
    ? `${word} is the answer this route takes to ${asked}.`
    : takes
      ? `Answer ${word.toLowerCase()} to ${asked} instead.`
      : on ? `${word} follows from the answers above.` : `The route never reaches ${asked}.`
  return h('g', {
    'aria-label'  : takes ? said : undefined,
    'class'       : ['tm-lanes-answer', `tm-lanes-${cap.yes ? 'yes' : 'no'}`, {
      'tm-lanes-fixed' : on && !askable(seat.step),
      'tm-lanes-rest'  : !on,
      'tm-lanes-taken' : taken,
      'tm-lanes-takes' : takes
    }],
    'data-answer' : cap.yes ? 'yes' : 'no',
    'data-takes'  : takes ? '1' : undefined,
    'role'        : takes ? 'button' : undefined,
    'tabindex'    : takes ? 0 : undefined
  }, [
    h('title', {}, said),
    h('path', { d: cap.d }),
    h('text', { x: cap.x, y: cap.y }, cap.word)
  ])
}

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
  const route            = reading.route.value
  const lit              = reading.lit.value
  const { links, seats } = PLAN.order(route)
  return h('svg', {
    'aria-label'     : 'Every step the fetch can take for one gauge, in the lane where its work happens, '
                     + 'with the route this gauge takes drawn in',
    'class'          : ['tm-lanes-plate', { 'tm-lanes-focus': lit }],
    'role'           : 'group',
    'viewBox'        : `0 0 ${lanes.width} ${PLAN.height}`,
    ...on
  }, [
    h('defs', {}, TONES.map(edge)),
    ...bands(),
    ...heads(),
    h('rect', {
      class  : ['tm-lanes-row', { 'tm-lanes-row-on': now && 'seat' in now }],
      height : lanes.rows.pitch,
      style  : { transform: `translateY(${row - lanes.rows.pitch / 2}px)` },
      width  : lanes.width,
      x      : 0,
      y      : 0
    }),
    h('g', {}, links.map(link => h('path', {
      class : ['tm-lanes-link', `tm-lanes-${link.tone}`, {
        'tm-lanes-in'  : lit?.links.has(link.key),
        'tm-lanes-off' : !route.links.includes(link.key)
      }],
      d     : link.d,
      key   : link.key
    }))),
    h('g', {}, seats.map(seat => seated(seat, reading))),
    h(LanesTrace, { reading })
  ])
}

/**
 * The gradient each box's border takes from the color of the answer that led
 * into it.
 */
const edge = (tone: (typeof TONES)[number]): VNode => h('linearGradient', {
  id : `tm-lanes-edge-${tone}`,
  x1 : 0,
  x2 : 1,
  y1 : 0,
  y2 : 1
}, [
  h('stop', { class: `tm-lanes-stop-${tone}`, offset: 0 }),
  h('stop', { class: `tm-lanes-soft-${tone}`, offset: 1 })
])

/**
 * Each lane's head, its icon and its name centered together over the lane.
 */
function heads(): VNode[] {
  const { across, band, heads: head } = PLAN.lanes
  const reach                         = {
    height : head.reach,
    width  : 2 * (band.half - band.inset),
    x      : band.inset - band.half,
    y      : -head.lift - head.reach / 2
  }
  return steps.WHERE.map(where => {
    const left = -(head.gap + steps.NAMED[where].length * head.advance) / 2
    return h('g', {
      'class'     : 'tm-lanes-head',
      'data-lane' : where,
      'transform' : `translate(${across[where]} ${head.y})`
    }, [
      h('rect', { class: 'tm-lanes-reach', ...reach }),
      h('path', {
        class     : ['tm-lanes-icon', `tm-lanes-${where}`],
        d         : LANED[where],
        transform : `translate(${left + head.icon} ${-head.lift}) scale(${head.scale})`
      }),
      h('text', { class: 'tm-lanes-name', x: left + head.gap }, steps.NAMED[where])
    ])
  })
}

/**
 * What a reader's pointer or focus has fallen on, as a lane's head, an answer
 * of a question, a step's box, or nothing.
 */
function held(event: Event): Held | undefined {
  const lane   = steps.WHERE.find(where => where === reaching(event.target, 'lane')?.dataset.lane)
  const seat   = reaching(event.target, 'seat')?.dataset.seat
  const answer = reaching(event.target, 'answer')?.dataset.answer
  if (lane) return { lane }
  return seat ? { seat, yes: answer === undefined ? undefined : answer === 'yes' } : undefined
}

/**
 * One step's box on its seat, filled and bordered in the color of the answer
 * that led the route into it, dashed where the route never reaches it, and
 * faded ahead of the dot.
 */
function seated(seat: Seat, reading: Reading): VNode {
  const { box } = PLAN.lanes
  const step    = steps.STEPS[seat.step]
  const index   = reading.route.value.seats.indexOf(seat.key)
  const reached = reading.run.reached.value
  const shape   = { height: box.tall * 2, rx: seat.round, width: seat.half * 2, x: -seat.half, y: -box.tall }
  const icon    = { transform: seat.icon }
  return h('g', {
    'class'     : ['tm-lanes-seat', `tm-lanes-${step.kind}`, {
      'tm-lanes-ahead'   : index > reached,
      'tm-lanes-current' : index >= 0 && index === reached,
      'tm-lanes-in'      : reading.lit.value?.seats.has(seat.key)
    }],
    'data-seat' : seat.key,
    'key'       : seat.key,
    'transform' : `translate(${seat.x} ${seat.y})`
  }, [
    h('g', { class: `tm-lanes-${reading.route.value.tone(seat.key)}` }, [
      h('rect', { class: 'tm-lanes-fill', ...shape }),
      h('path', { class: ['tm-lanes-icon', `tm-lanes-${step.where}`], d: ICONED[step.icon], ...icon }),
      step.icon === 'server' ? h('path', { class: 'tm-lanes-lights', d: LIGHTS, ...icon }) : null,
      worded(seat),
      ...seat.asks ? seat.caps.map(cap => capped(seat, cap, reading)) : [],
      seat.asks ? h('path', { class: 'tm-lanes-parting', d: seat.parting }) : null,
      h('rect', { class: 'tm-lanes-box', ...shape })
    ])
  ])
}

/**
 * The words a step's box reads, a line to a row, with anything in backticks
 * set as code.
 */
function worded(seat: Seat): VNode {
  const [x, y] = seat.words
  return h('text', { class: 'tm-lanes-words', x, y }, steps.STEPS[seat.step].lines.map((line, index) =>
    h('tspan', { dy: index > 0 ? PLAN.lanes.words.leading : 0, x }, coded(line).map(piece =>
      h('tspan', { class: piece.code ? 'tm-lanes-code' : undefined }, piece.text)))))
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
