import { flag, fmt } from '@tidemark/kit/drawing'
import { tv }        from 'tailwind-variants/lite'
import { type PropType, type VNode, computed, defineComponent, onMounted, ref, watch } from 'vue'

import { Course }         from '../../../../lib/shared/gauges/lanes/course.ts'
import type { Link }      from '../../../../lib/shared/gauges/lanes/link.ts'
import { type Lit, PLAN } from '../../../../lib/shared/gauges/lanes/plan.ts'
import type { Tone }      from '../../../../lib/shared/gauges/lanes/route.ts'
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
 * The parts of the trace: each link of the route lit along a gradient from
 * the plain line into the color of the answer that sent the fetch down it,
 * each box's round lit in the color of the answer that led into the box, and
 * the dot at the head of what is lit, in that same color within a faint halo,
 * shown only while it moves. A held mark sets back every part it does not
 * touch.
 */
const PARTS = tv({
  slots: {
    dot   : 'pointer-events-none ease-steady motion-safe:transition-opacity motion-safe:duration-hover',
    halo  : 'opacity-20',
    lit   : 'pointer-events-none fill-none raised-stroke-ink/72 stroke-2.3 motion-safe:transition-opacity',
    round : 'pointer-events-none fill-none stroke-2.6 motion-safe:transition-opacity',
    spot  : 'ease-steady motion-safe:transition-colors motion-safe:duration-hover'
  },

  variants: {
    dim    : { true: { lit: 'opacity-20', round: 'opacity-32' } },
    moving : { false: { dot: 'opacity-0' }, true: { dot: 'opacity-100' } },

    tone: {
      no    : { round: 'stroke-apricot-shown', spot: 'fill-apricot-shown' },
      off   : { round: 'raised-stroke-ink/72', spot: 'raised-fill-ink/72' },
      plain : { round: 'raised-stroke-ink/72', spot: 'raised-fill-ink/72' },
      yes   : { round: 'stroke-link', spot: 'fill-link' }
    }
  }
})

/**
 * The gradient a lit link's color runs along, from the plate's own line into
 * the color of the answer that sent the fetch down it.
 */
function lead(link: Link): VNode {
  const [[x1, y1], [x2, y2]] = link.lead
  const stop                 = link.tone === 'yes' ? 'stop-link' : 'stop-apricot-shown'
  return (
    <linearGradient
      gradientUnits='userSpaceOnUse'
      id={leadOf(link)}
      x1={fmt(x1)}
      x2={fmt(x2)}
      y1={fmt(y1)}
      y2={fmt(y2)}
    >
      <stop class='raised-stop-ink/72' offset={0} />
      <stop class={stop} offset={0.5} />
      <stop class={stop} offset={1} />
    </linearGradient>
  )
}

const leadOf = (link: Link): string => `tm-lanes-lead-${link.from.key}-${link.to.key}`

/**
 * A link of the route, lit as far as the dot has run down it in the color of
 * the answer that sent the fetch down it.
 */
function litLink(link: Link, tracing: Tracing): VNode {
  const colored = link.tone === 'plain' ? {} : { stroke: `url(#${leadOf(link)})` }
  const held    = tracing.lit?.links.has(link.key) ?? false
  return (
    <path
      class={PARTS({ dim: Boolean(tracing.lit) && !held }).lit()}
      d={link.d}
      data-in={flag(held)}
      data-lit=''
      data-part={link.key}
      data-tone={link.tone}
      key={link.key}
      stroke-linecap='round'
      stroke-linejoin='round'
      style={{ ...colored, ...shown(link.key, tracing) }}
    />
  )
}

/**
 * A box's round, lit as far as the dot has run round it in the color of the
 * answer that led into the box.
 */
function round(seat: string, d: string, tone: Tone, tracing: Tracing): VNode {
  const held = tracing.lit?.seats.has(seat) ?? false
  return (
    <path
      class={PARTS({ dim: Boolean(tracing.lit) && !held, tone }).round()}
      d={d}
      data-in={flag(held)}
      data-part={seat}
      data-round=''
      data-tone={tone}
      key={seat}
      stroke-linecap='round'
      stroke-linejoin='round'
      style={shown(seat, tracing)}
    />
  )
}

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
      const tone    = (moving && (moving.rounds ? route.tone(moving.key) : PLAN.links.get(moving.key)!.tone)) ?? 'plain'
      const parts   = PARTS({ moving: Boolean(point), tone })
      return (
        <g data-trace='' ref={root}>
          <defs>{links.filter(link => link.tone !== 'plain').map(lead)}</defs>
          {links.map(link => litLink(link, tracing))}
          {route.seats.map(seat => round(seat, orbits.value.get(seat)!, route.tone(seat), tracing))}
          <g
            class={parts.dot()}
            data-dot=''
            data-moving={flag(Boolean(point))}
            data-tone={tone}
            transform={point ? `translate(${point.x} ${point.y})` : undefined}
          >
            <circle class={[parts.spot(), parts.halo()]} r={dot.halo} />
            <circle class={parts.spot()} r={dot.radius} />
          </g>
        </g>
      )
    }
  }
})
