import { type PropType, type VNode, computed, defineComponent, h, onMounted, ref, watch } from 'vue'

import { Course }         from '../../../../lib/shared/gauges/lanes/course.ts'
import type { Link }      from '../../../../lib/shared/gauges/lanes/link.ts'
import { type Lit, PLAN } from '../../../../lib/shared/gauges/lanes/plan.ts'
import type { Reading }   from './reading.ts'

/**
 * How far the dot has run down the course the lanes measured, and what the
 * held mark lights, which every part of the trace is drawn from.
 */
interface Tracing {
  at     : number
  course : Course
  lit?   : Lit
}

/**
 * The gradient a lit link's color runs along, from the plate's own line into
 * the color of the answer that sent the fetch down it.
 */
function lead(link: Link): VNode {
  const [[x1, y1], [x2, y2]] = link.lead
  return h('linearGradient', { gradientUnits: 'userSpaceOnUse', id: leadOf(link), x1, x2, y1, y2 }, [
    h('stop', { class: 'tm-lanes-stop-line', offset: 0 }),
    h('stop', { class: `tm-lanes-stop-${link.tone}`, offset: 0.5 }),
    h('stop', { class: `tm-lanes-stop-${link.tone}`, offset: 1 })
  ])
}

const leadOf = (link: Link): string => `tm-lanes-lead-${link.from.key}-${link.to.key}`

/**
 * A link of the route, lit as far as the dot has run down it in the color of
 * the answer that sent the fetch down it.
 */
function litLink(link: Link, tracing: Tracing): VNode {
  const colored = link.tone === 'plain' ? {} : { stroke: `url(#${leadOf(link)})` }
  const held    = tracing.lit?.links.has(link.key)
  return h('path', {
    'class'     : ['tm-lanes-lit', `tm-lanes-${link.tone}`, { 'tm-lanes-in': held }],
    'd'         : link.d,
    'data-part' : link.key,
    'key'       : link.key,
    'style'     : { ...colored, ...shown(link.key, tracing) }
  })
}

/**
 * A box's round, lit as far as the dot has run round it in the color of the
 * answer that led into the box.
 */
const round = (seat: string, d: string, tone: string, tracing: Tracing): VNode => h('path', {
  'class'     : ['tm-lanes-round', `tm-lanes-${tone}`, { 'tm-lanes-in': tracing.lit?.seats.has(seat) }],
  'd'         : d,
  'data-part' : seat,
  'key'       : seat,
  'style'     : shown(seat, tracing)
})

/**
 * The dashes that draw a part in as far as the dot has run along it, or
 * nothing before the part is measured, which leaves it drawn whole.
 */
function shown(key: string, { at, course }: Tracing): Record<string, number | string> | undefined {
  const part = course.part(key)
  return part && {
    strokeDasharray  : `${part.length} ${part.length}`,
    strokeDashoffset : part.length * (1 - course.drawn(part, at))
  }
}

/**
 * The route drawn in as far as the dot has run, each box's round lit behind
 * the dot and each link after it, with the dot itself at the head of what is
 * lit.
 *
 * Every part is measured on the plate once the route is drawn, and the course
 * those lengths lay is handed to the reading, which plays it. Before a part is
 * measured it is drawn whole, so the page reads the whole route before any
 * script runs.
 */
export const LanesTrace = defineComponent({
  name  : 'LanesTrace',
  props : { reading: { required: true, type: Object as PropType<Reading> } },

  setup(props) {
    const root    = ref<SVGGElement>()
    const drawn   = new Map<string, SVGGeometryElement>()
    const orbits  = computed(() => PLAN.rounds(props.reading.route.value))
    const measure = (): void => {
      drawn.clear()
      root.value!.querySelectorAll<SVGGeometryElement>('[data-part]').forEach(each => {
        drawn.set(each.dataset.part!, each)
      })
      props.reading.laid(Course.along(props.reading.route.value, key => drawn.get(key)!.getTotalLength()))
    }
    onMounted(measure)
    watch(props.reading.route, measure, { flush: 'post' })

    return () => {
      const route            = props.reading.route.value
      const tracing: Tracing = {
        at     : props.reading.run.travelled.value,
        course : props.reading.run.course.value,
        lit    : props.reading.lit.value
      }
      const { dot } = PLAN.lanes
      const links   = route.links.map(key => PLAN.links.get(key)!)
      const moving  = tracing.course.at(tracing.at)
      const point   = moving && drawn.get(moving.key)?.getPointAtLength(tracing.at - moving.from)
      const tone    = moving && (moving.rounds ? route.tone(moving.key) : PLAN.links.get(moving.key)!.tone)
      return h('g', { class: 'tm-lanes-trace', ref: root }, [
        h('defs', {}, links.filter(link => link.tone !== 'plain').map(lead)),
        ...links.map(link => litLink(link, tracing)),
        ...route.seats.map(seat => round(seat, orbits.value.get(seat)!, route.tone(seat), tracing)),
        h('g', {
          class     : ['tm-lanes-dot', `tm-lanes-${tone ?? 'plain'}`, { 'tm-lanes-moving': point }],
          transform : point ? `translate(${point.x} ${point.y})` : undefined
        }, [h('circle', { class: 'tm-lanes-halo', r: dot.halo }), h('circle', { r: dot.radius })])
      ])
    }
  }
})
