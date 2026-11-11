import * as svg                   from '@tidemark/kit/drawing'
import { type PropType, type Ref, type VNode, defineComponent, nextTick, ref, watch } from 'vue'

import { of }                      from '../../../lib/shared/drawing/paint.ts'
import { COAST, inset }            from './places.ts'
import { ZOOMED }                  from './parts.ts'

/**
 * How far from a pin a press may land and still take it, in pixels, the
 * margin the map keeps around the gauges for their tags, and how near the
 * map's right edge a pin sets its tag to its left instead.
 */
const REACH  = 28
export const MARGIN = 30
const ROOM   = 150

/**
 * The radius of the ring round the gauge held, in pixels.
 */
export const RINGED = 8.5
/**
 * The radius of each pin, in pixels.
 */
export const PINNED = 4

/**
 * The coast as the frame maps it.
 */
export type Mapped = ReturnType<typeof inset>

/**
 * The shore on the sea `width` by `height`, its land reaching past the shore's
 * northern edge, every gauge a pin, the gauge `held` ringed and the gauge
 * `near` ringed quietly.
 */
function sheet(map: Mapped, width: number, height: number, held: number, near?: number): VNode {
  const [x, y] = map.at[held]!
  return (
    <svg aria-hidden='true' class={ZOOMED.sheet()} viewBox={`0 0 ${width} ${height}`}>
      <rect class={ZOOMED.sea()} height={height} width={width} />
      <rect class={of('coast-land')} height={svg.fmt(Math.max(0, map.north + 1))} width={width} />
      <path class={of('coast-land')} d={map.shore} fill-rule='evenodd' />
      <path class={of('ground')} d={map.shore} />
      {map.at.map(([px, py], place) => (
        <circle class={ZOOMED.pin()} cx={svg.fmt(px)} cy={svg.fmt(py)} data-zoom={place === held ? 'held' : 'pin'} r={PINNED} />
      ))}
      {near !== undefined && near !== held
        ? <circle class={ZOOMED.near()} cx={svg.fmt(map.at[near]![0])} cy={svg.fmt(map.at[near]![1])} r='8' />
        : null}
      <circle class={ZOOMED.ringed()} cx={svg.fmt(x)} cy={svg.fmt(y)} data-zoom='held' r={RINGED} />
    </svg>
  )
}

/**
 * The short name of the gauge `place` on a raised tag beside its pin, to its
 * left near the map's right edge.
 */
function tag([x, y]: svg.Point, place: number, width: number): VNode {
  const side = x > width - ROOM ? { right: `${svg.fmt(width - x + 14)}px` } : { left: `${svg.fmt(x + 14)}px` }
  return <span aria-hidden='true' class={ZOOMED.tag()} data-zoom='label' style={{ ...side, top: `${svg.fmt(y)}px` }}>{COAST[place]!.short}</span>
}

/**
 * The gauge whose pin on `root` stands nearest where `event` points, if any
 * stands within reach.
 */
function nearest(root: HTMLElement, at: readonly svg.Point[], event: MouseEvent): number | undefined {
  const box = root.getBoundingClientRect()
  const point: svg.Point = [event.clientX - box.left, event.clientY - box.top]
  const place = at.reduce((best, one, here) => svg.distance(one, point) < svg.distance(at[best]!, point) ? here : best, 0)
  return svg.distance(at[place]!, point) <= REACH ? place : undefined
}

/**
 * Moves the focus from the pin `place` to the next west or east as an arrow
 * key in `event` asks.
 */
function stepped(seats: readonly HTMLButtonElement[], event: KeyboardEvent, place: number): void {
  const by = { ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1 }[event.key]
  if (by === undefined) return
  event.preventDefault()
  seats[Math.min(COAST.length - 1, Math.max(0, place + by))]?.focus()
}

/**
 * What a pin's button reads and moves: the gauge held, the gauge a reader
 * points at or focuses, the press and the arrow keys, and every pin's button.
 */
interface Seating {
  held  : () => number
  near  : Ref<number | undefined>
  press : (event: MouseEvent, place: number) => void
  seats : Ref<HTMLButtonElement[]>
  step  : (event: KeyboardEvent, place: number) => void
}

/**
 * The button over the pin of the gauge `place` at `at`, which the focus lands
 * on and a press or Enter opens.
 */
function seat([x, y]: svg.Point, place: number, on: Seating): VNode {
  return (
    <button
      aria-label={`${COAST[place]!.title}, open its pass`}
      class={ZOOMED.seat()}
      onBlur={() => { on.near.value = undefined }}
      onClick={(event: MouseEvent) => { on.press(event, place) }}
      onFocus={() => { on.near.value = place }}
      onKeydown={(event: KeyboardEvent) => { on.step(event, place) }}
      ref={(one: unknown) => { if (one) on.seats.value[place] = one as HTMLButtonElement }}
      style={{ left: `${svg.fmt(x)}px`, top: `${svg.fmt(y)}px` }}
      tabindex={place === on.held() ? 0 : -1}
      type='button'
    />
  )
}

/**
 * The coast's map `map` filling the frame `width` by `height`, the gauges as
 * pins, which a widget zooms into a gauge's drawing from. A reader points
 * along the coast and the pin nearest within reach takes a quiet ring and a
 * tag with its short name, and a press there emits `open` with the gauge.
 * Each pin is a button the focus lands on, only the held one in the tab
 * order, the arrow keys stepping from pin to pin west and east and Enter
 * opening the one focused, and the focus comes back to the held pin as the
 * map returns.
 */
export const CoastMap = defineComponent({
  emits : ['open'],
  name  : 'PassCoastMap',
  props : {
    height : { required: true, type: Number },
    held   : { required: true, type: Number },
    map    : { required: true, type: Object as PropType<Mapped> },
    open   : { required: true, type: Boolean },
    width  : { required: true, type: Number }
  },

  setup(props, { emit }) {
    const root  = ref<HTMLElement>()
    const seats = ref<HTMLButtonElement[]>([])
    const near  = ref<number>()
    const press = (event: MouseEvent, place?: number): void => {
      event.stopPropagation()
      const taken = event.detail === 0 ? place : nearest(root.value!, props.map.at, event) ?? place
      if (taken !== undefined) emit('open', taken)
    }
    const seating: Seating = {
      held  : () => props.held,
      near,
      press,
      seats,
      step  : (event, place) => { stepped(seats.value, event, place) }
    }
    watch(() => props.open, open => { if (!open) void nextTick(() => seats.value[props.held]?.focus({ preventScroll: true })) })
    return () => {
      const marked = near.value ?? props.held
      return (
        <div
          class={ZOOMED.map()}
          data-open={props.open ? '' : undefined}
          data-zoom='map'
          inert={props.open}
          onClick={press}
          onPointerleave={() => { near.value = undefined }}
          onPointermove={(event: PointerEvent) => { near.value = nearest(root.value!, props.map.at, event) }}
          ref={root}
          style={{ transformOrigin: props.map.at[props.held]!.map(at => `${svg.fmt(at)}px`).join(' ') }}
        >
          {sheet(props.map, props.width, props.height, props.held, near.value)}
          <span class={ZOOMED.hint()} data-zoom='label'>Press a gauge</span>
          {tag(props.map.at[marked]!, marked, props.width)}
          {props.map.at.map((at, place) => seat(at, place, seating))}
        </div>
      )
    }
  }
})

