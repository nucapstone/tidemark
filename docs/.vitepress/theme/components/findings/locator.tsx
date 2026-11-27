import * as svg from '@tidemark/kit/drawing'
import { type PropType, defineComponent, onMounted, ref, useId, watch } from 'vue'

import { LAND, PLATE, REACH, STANDS, inside } from '../../../lib/shared/findings/locator.ts'
import type { Ridge }                         from '../../../lib/shared/findings/ridges.ts'
import { SAND, GRAY, tint }                   from './ridging.ts'
import { type Springs, useSprung }            from './springs.ts'

/**
 * How far in the view closes on a gauge, as a multiple of the view that holds
 * the whole coast, and how quickly its spring pulls, per second.
 */
const VIEW = { close: 2.4, hertz: 1.15 * 0.7 } as const
/**
 * The pull of the ring's own spring, per second.
 */
const RING = 2.4

/**
 * The small map: the coast with every gauge on it, whose view travels to the
 * pointed gauge under a ring kept on it and a dotted wake behind, and draws
 * back to the whole coast once none is pointed at.
 */
export const Locator = defineComponent({
  name  : 'Locator',
  props : {
    among  : { required: true, type: Array as PropType<readonly Ridge[]> },
    dot    : { required: true, type: Function as PropType<(gauge: Ridge) => string> },
    height : { required: true, type: Number },
    hue    : { required: true, type: String },
    shown  : { default: null, type: Object as PropType<Ridge | null> },
    still  : { required: true, type: Boolean },
    width  : { required: true, type: Number }
  },

  setup(props) {
    const id    = useId()
    const pulse = ref<SVGCircleElement>()
    const wake  = ref<SVGPathElement>()
    const pin   = ref<SVGGElement>()
    const world = ref<SVGGElement>()
    /** Where the ring set out from on its last trip, on the plate. */
    let from: svg.Point | null = null
    const fit  = (): number => Math.min(props.width / PLATE.width, props.height / PLATE.height)
    const spot = (): svg.Point => props.shown ? STANDS.get(props.shown.station)! : [PLATE.width / 2, PLATE.height / 2]

    const paint = (springs: Springs): void => {
      const { height: h, width: w } = props
      const k = Math.exp(springs.at('zoom', Math.log(fit())))
      const x = inside(springs.at('x'), w / 2 / k, 0, PLATE.width)
      const y = inside(springs.at('y'), h / 2 / k, ...REACH)
      world.value?.setAttribute('transform', `translate(${(w / 2 - x * k).toFixed(2)} ${(h / 2 - y * k).toFixed(2)}) scale(${k.toFixed(4)})`)
      pin.value?.setAttribute('transform', `translate(${(w / 2 + (springs.at('ring-x') - x) * k).toFixed(2)} ${(h / 2 + (springs.at('ring-y') - y) * k).toFixed(2)})`)
      if (pin.value) pin.value.style.opacity = svg.clamp(springs.at('ring')).toFixed(3)
      if (!wake.value) return
      const now: svg.Point = [springs.at('ring-x'), springs.at('ring-y')]
      const to             = spot()
      const all            = from ? svg.distance(from, to) : 0
      const left           = all > 1 && props.shown ? svg.distance(now, to) / all : 0
      wake.value.setAttribute('d', from && left > 0.01 ? `M${svg.fmt(from[0])} ${svg.fmt(from[1])}L${svg.fmt(now[0])} ${svg.fmt(now[1])}` : '')
      wake.value.style.opacity = (0.8 * svg.clamp(left * 1.6)).toFixed(3)
    }

    const { go, springs } = useSprung(() => props.still, paint)

    const aim = (): void => {
      const [x, y] = spot()
      const hidden = springs.at('ring') < 0.03
      from = props.shown && !hidden ? [springs.at('ring-x'), springs.at('ring-y')] : null
      springs.aim('x', x, VIEW.hertz)
      springs.aim('y', y, VIEW.hertz)
      springs.aim('zoom', Math.log(fit() * (props.shown ? VIEW.close : 1)), VIEW.hertz)
      springs.aim('ring', props.shown ? 1 : 0, RING)
      if (props.shown) {
        springs.aim('ring-x', x, VIEW.hertz)
        springs.aim('ring-y', y, VIEW.hertz)
        if (hidden) springs.land(['ring-x', 'ring-y'])
      }
    }

    watch(() => [props.shown?.station, props.still], () => {
      aim()
      go()
      if (props.shown && !props.still) {
        pulse.value?.animate(
          [{ opacity: 0.9, transform: 'scale(0.25)' }, { opacity: 0, transform: 'scale(1)' }],
          { delay: 420, duration: 900, easing: 'ease-out', iterations: 1 }
        )
      }
    }, { flush: 'post' })
    watch(() => [props.width, props.height], () => {
      aim()
      springs.land()
      paint(springs)
    }, { flush: 'post' })
    onMounted(() => {
      aim()
      springs.land()
      paint(springs)
    })

    return () => {
      const { height: h, width: w } = props
      const others = [...STANDS.keys()].filter(station => !props.among.some(gauge => gauge.station === station))
      const dotOf  = (station: string, color: string, size: number) => {
        const [px, py] = STANDS.get(station)!
        return <path d={`M${svg.fmt(px)} ${svg.fmt(py)}h0.01`} key={station} stroke={color} stroke-linecap='round' stroke-width={size} style={{ vectorEffect: 'non-scaling-stroke' }} />
      }
      return (
        <svg aria-hidden='true' class='block flex-none' data-map='' height={h} viewBox={`0 0 ${w} ${h}`} width={w}>
          <defs><clipPath id={`${id}-plate`}><rect height={h} rx={5} width={w} /></clipPath></defs>
          <g clip-path={`url(#${id}-plate)`}>
            <rect fill='var(--tm-color-water)' height={h} width={w} />
            <g ref={world}>
              <path d={LAND} fill={tint(SAND, 24)} fill-rule='evenodd' stroke={SAND} stroke-width={0.8} style={{ vectorEffect: 'non-scaling-stroke' }} />
              {others.map(station => dotOf(station, GRAY, 3.5))}
              {props.among.map(gauge => dotOf(gauge.station, 'var(--tm-raised)', 8))}
              {props.among.map(gauge => dotOf(gauge.station, props.dot(gauge), 5.5))}
              <path fill='none' ref={wake} stroke={props.hue} stroke-dasharray='1 5' stroke-linecap='round' stroke-width={2.4} style={{ vectorEffect: 'non-scaling-stroke' }} />
            </g>
            <g ref={pin}>
              <circle fill='none' opacity={0} r={22} ref={pulse} stroke={props.hue} stroke-width={2} />
              <circle fill='none' r={9.5} stroke='var(--tm-raised)' stroke-width={5} />
              <circle fill='none' r={9.5} stroke={props.hue} stroke-width={2.4} />
              <circle fill={props.hue} r={4.2} stroke='var(--tm-raised)' stroke-width={1.6} />
            </g>
          </g>
          <rect fill='none' height={h - 1} rx={5} stroke='var(--tm-quiet)' stroke-opacity={0.5} width={w - 1} x={0.5} y={0.5} />
        </svg>
      )
    }
  }
})
