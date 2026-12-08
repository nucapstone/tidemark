import * as svg from '@tidemark/kit/drawing'
import { type PropType, type Ref, type VNode, defineComponent, onMounted, ref, useId, watch } from 'vue'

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

type Props = {
  readonly among  : readonly Ridge[]
  readonly dot    : (gauge: Ridge) => string
  readonly height : number
  readonly hue    : string
  readonly shown  : Ridge | null
  readonly still  : boolean
  readonly width  : number
}

/**
 * The elements the map's springs move.
 */
interface Parts {
  readonly pin   : Ref<SVGGElement | undefined>
  readonly pulse : Ref<SVGCircleElement | undefined>
  readonly wake  : Ref<SVGPathElement | undefined>
  readonly world : Ref<SVGGElement | undefined>
}

const fit  = (props: Props): number => Math.min(props.width / PLATE.width, props.height / PLATE.height)
const spot = (props: Props): svg.Point => props.shown ? STANDS.get(props.shown.station)! : [PLATE.width / 2, PLATE.height / 2]

/**
 * Sets the view and the ring to where the springs hold them.
 */
const paintView = (props: Props, parts: Parts, springs: Springs): void => {
  const { height: h, width: w } = props
  const k = Math.exp(springs.at('zoom', Math.log(fit(props))))
  const x = inside(springs.at('x'), w / 2 / k, 0, PLATE.width)
  const y = inside(springs.at('y'), h / 2 / k, ...REACH)
  parts.world.value?.setAttribute('transform', `translate(${(w / 2 - x * k).toFixed(2)} ${(h / 2 - y * k).toFixed(2)}) scale(${k.toFixed(4)})`)
  parts.pin.value?.setAttribute('transform', `translate(${(w / 2 + (springs.at('ring-x') - x) * k).toFixed(2)} ${(h / 2 + (springs.at('ring-y') - y) * k).toFixed(2)})`)
  if (parts.pin.value) parts.pin.value.style.opacity = svg.clamp(springs.at('ring')).toFixed(3)
}

/**
 * Draws the dotted wake from where the ring set out `from` to where it is.
 */
const paintWake = (props: Props, wake: SVGPathElement, springs: Springs, from: svg.Point | null): void => {
  const now: svg.Point = [springs.at('ring-x'), springs.at('ring-y')]
  const to             = spot(props)
  const all            = from ? svg.distance(from, to) : 0
  const left           = all > 1 && props.shown ? svg.distance(now, to) / all : 0
  wake.setAttribute('d', from && left > 0.01 ? `M${svg.fmt(from[0])} ${svg.fmt(from[1])}L${svg.fmt(now[0])} ${svg.fmt(now[1])}` : '')
  wake.style.opacity = (0.8 * svg.clamp(left * 1.6)).toFixed(3)
}

/**
 * Aims the springs at the pointed gauge, or at the whole coast where none is,
 * and returns where the ring set out from, null where it was not showing.
 */
const aimAt = (props: Props, springs: Springs): svg.Point | null => {
  const [x, y]  = spot(props)
  const hidden   = springs.at('ring') < 0.03
  const from     = props.shown && !hidden ? [springs.at('ring-x'), springs.at('ring-y')] as svg.Point : null
  springs.aim('x', x, VIEW.hertz)
  springs.aim('y', y, VIEW.hertz)
  springs.aim('zoom', Math.log(fit(props) * (props.shown ? VIEW.close : 1)), VIEW.hertz)
  springs.aim('ring', props.shown ? 1 : 0, RING)
  if (props.shown) {
    springs.aim('ring-x', x, VIEW.hertz)
    springs.aim('ring-y', y, VIEW.hertz)
    if (hidden) springs.land(['ring-x', 'ring-y'])
  }
  return from
}

/**
 * Runs the map's springs, aiming them again when the pointed gauge or the
 * map's size changes, and sending the ring's pulse out on each new gauge.
 */
const useView = (props: Props, parts: Parts): void => {
  let from: svg.Point | null = null
  const paint = (springs: Springs): void => {
    paintView(props, parts, springs)
    if (parts.wake.value) paintWake(props, parts.wake.value, springs, from)
  }
  const { go, springs } = useSprung(() => props.still, paint)
  const settle = (): void => {
    from = aimAt(props, springs)
    springs.land()
    paint(springs)
  }

  watch(() => [props.shown?.station, props.still], () => {
    from = aimAt(props, springs)
    go()
    if (props.shown && !props.still) {
      parts.pulse.value?.animate(
        [{ opacity: 0.9, transform: 'scale(0.25)' }, { opacity: 0, transform: 'scale(1)' }],
        { delay: 420, duration: 900, easing: 'ease-out', iterations: 1 }
      )
    }
  }, { flush: 'post' })
  watch(() => [props.width, props.height], settle, { flush: 'post' })
  onMounted(settle)
}

const dotOf = (station: string, color: string, size: number): VNode => {
  const [px, py] = STANDS.get(station)!
  return <path d={`M${svg.fmt(px)} ${svg.fmt(py)}h0.01`} key={station} stroke={color} stroke-linecap='round' stroke-width={size} style={{ vectorEffect: 'non-scaling-stroke' }} />
}

/**
 * The map's drawing: the coast and its gauges under the view's group, and the
 * ring, with its pulse, over it.
 */
const drawn = (props: Props, parts: Parts, id: string): VNode => {
  const { height: h, width: w } = props
  const others = [...STANDS.keys()].filter(station => !props.among.some(gauge => gauge.station === station))
  return (
    <svg aria-hidden='true' class='block flex-none' data-map='' height={h} viewBox={`0 0 ${w} ${h}`} width={w}>
      <defs><clipPath id={`${id}-plate`}><rect height={h} rx={5} width={w} /></clipPath></defs>
      <g clip-path={`url(#${id}-plate)`}>
        <rect fill='var(--tm-color-water)' height={h} width={w} />
        <g ref={parts.world}>
          <path d={LAND} fill={tint(SAND, 24)} fill-rule='evenodd' stroke={SAND} stroke-width={0.8} style={{ vectorEffect: 'non-scaling-stroke' }} />
          {others.map(station => dotOf(station, GRAY, 3.5))}
          {props.among.map(gauge => dotOf(gauge.station, 'var(--tm-raised)', 8))}
          {props.among.map(gauge => dotOf(gauge.station, props.dot(gauge), 5.5))}
          <path fill='none' ref={parts.wake} stroke={props.hue} stroke-dasharray='1 5' stroke-linecap='round' stroke-width={2.4} style={{ vectorEffect: 'non-scaling-stroke' }} />
        </g>
        <g ref={parts.pin}>
          <circle fill='none' opacity={0} r={22} ref={parts.pulse} stroke={props.hue} stroke-width={2} />
          <circle fill='none' r={9.5} stroke='var(--tm-raised)' stroke-width={5} />
          <circle fill='none' r={9.5} stroke={props.hue} stroke-width={2.4} />
          <circle fill={props.hue} r={4.2} stroke='var(--tm-raised)' stroke-width={1.6} />
        </g>
      </g>
      <rect fill='none' height={h - 1} rx={5} stroke='var(--tm-quiet)' stroke-opacity={0.5} width={w - 1} x={0.5} y={0.5} />
    </svg>
  )
}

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
    const parts: Parts = { pin: ref(), pulse: ref(), wake: ref(), world: ref() }
    const id           = useId()
    useView(props, parts)
    return () => drawn(props, parts, id)
  }
})
