import { Reach }                            from '@tidemark/kit/chrome'
import { type Point, clamp, distance, fmt } from '@tidemark/kit/drawing'
import { least }                            from 'd3-array'
import { type PropType, type VNode, defineComponent, toRef, withDirectives } from 'vue'

import { type Box, type Spot, besideOf, crossed } from './beside.ts'
import { vFaded, vWhole }                         from './directives.ts'
import { at }                                     from './figure.tsx'
import { type Roster, TRACING, gaugeMark, hueOf } from './plate.tsx'
import { PAD, platedOf }                          from './spots.ts'

/**
 * How near a pointer comes to a gauge before the gauge lights, in pixels.
 */
const REACH = 24

/**
 * Draws a hairline from a gauge to its name where the name stands clear of
 * it, fading in with the name.
 */
function leaderOf(spot: Spot, box: Box, picked: boolean, aside = false): VNode | null {
  const x   = clamp(spot.x, box.from, box.from + box.wide)
  const y   = clamp(spot.y, box.top, box.top + box.tall)
  const gap = Math.hypot(x - spot.x, y - spot.y)
  if (gap < 18) return null
  const [ux, uy] = [(x - spot.x) / gap, (y - spot.y) / gap]
  return withDirectives(
    <path
      class={[
        'pointer-events-none pen-ink stroke-1',
        'motion-safe:transition-opacity duration-hover ease-glide',
        aside ? 'opacity-0' : picked ? 'opacity-70' : 'opacity-45'
      ]}
      d={`M${fmt(spot.x + ux * 11)},${fmt(spot.y + uy * 11)} L${fmt(x)},${fmt(y)}`}
      key={`${picked ? 'pin' : 'ghost'}-${spot.station}`}
      style={{ transitionDelay: picked && !aside ? '0ms' : 'var(--tm-pause-link)' }} />,
    [[vFaded, picked]]
  )
}

/**
 * Sets a gauge's name where `besideOf` placed it, keyed by its gauge so it
 * never travels from another gauge's place, its place in the display face
 * over the rest in small capitals for the picked gauge. The picked one's
 * name fades out where it is while a lit one's covers it.
 */
const nameOf = (spot: Spot, box: Box, picked: boolean, aside = false): VNode => withDirectives(
  <div
    aria-hidden='true'
    class={[
      'pointer-events-none absolute grid gap-1 rounded-6 border bg-raised px-8 py-4 shadow-lift '
    + 'motion-safe:transition-opacity duration-hover ease-glide',
      picked ? 'border-ink' : 'border-rule',
      aside ? 'opacity-0' : ''
    ]}
    data-name={picked ? 'pin' : 'ghost'}
    key={`${picked ? 'pin' : 'ghost'}-${spot.station}`}
    style={{
      left            : `${box.from}px`,
      maxWidth        : `${box.wide}px`,
      top             : `${box.top}px`,
      transitionDelay : picked && !aside ? '0ms' : 'var(--tm-pause-link)'
    }}
  >
    <span class={['font-title text-16 leading-20', picked ? 'text-ink' : 'text-quiet']}>{spot.head}</span>
    {spot.rest && picked ? <span class='caps leading-16 text-quiet'>{spot.rest}</span> : null}
  </div>,
  [[vWhole], [vFaded, picked]]
)

/**
 * Draws a gauge's mark where it is placed, a hairline back to where it
 * stands where the two part, and under it a halo in its hue grown while
 * the gauge is `lit`.
 */
const markOf = (spot: Spot, lit: boolean): VNode => (
  <g data-station={spot.station}>
    {spot.x === spot.true[0] && spot.y === spot.true[1]
      ? null
      : (
        <path class='pen-ink stroke-1 opacity-45'
          d={`M${fmt(spot.true[0])},${fmt(spot.true[1])} L${fmt(spot.x)},${fmt(spot.y)}`} />
      )}
    <g style={{ transform: at(spot.x, spot.y) }}>
      <circle
        class='veil-hue/45 motion-safe:transition-transform ease-glide'
        r={17}
        style={{
          '--tm-hue'           : hueOf(spot.anchor),
          'transform'          : `scale(${lit ? 1 : 0})`,
          'transitionDelay'    : lit ? 'var(--tm-pause-link)' : '0ms',
          'transitionDuration' : lit ? 'var(--tm-time-settle)' : 'var(--tm-time-hover)'
        }}
      />
    </g>
    <g transform={`translate(${fmt(spot.x)},${fmt(spot.y)})`}>{gaugeMark(spot.anchor, lit ? 6 : 4.75)}</g>
  </g>
)

/**
 * Draws the ring about the picked gauge, carried to each new pick.
 */
const ringOf = (spot: Spot): VNode => (
  <g class='motion-safe:transition-transform duration-settle ease-glide' data-ring=''
    style={{ transform: at(spot.x, spot.y) }}>
    <circle class='fill-none stroke-ink stroke-2' r={9.5} />
  </g>
)

/**
 * Finds the gauge nearest the pointer within `REACH` on a map whose box is
 * `box`, or `null` where none stands that near.
 */
function nearestOf(spots: readonly Spot[], event: MouseEvent, box: DOMRect): Spot | null {
  const pointer: Point = [event.clientX - box.left, event.clientY - box.top]
  const best = least(spots, spot => distance([spot.x, spot.y], pointer))
  return best && distance([best.x, best.y], pointer) < REACH ? best : null
}

/**
 * Walks the pick along the coast with the arrow keys, west or east.
 */
const walked = (
  spots  : readonly Spot[],
  chosen : number,
  pick   : (station: string) => void
) => (event: KeyboardEvent): void => {
  const by = event.key === 'ArrowLeft' || event.key === 'ArrowDown'
    ? -1
    : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : 0
  if (!by) return
  event.preventDefault()
  pick(spots[clamp(chosen + by, 0, spots.length - 1)]!.station)
}

/**
 * Binds the map's pointer: a press picks the nearest gauge, and a pointer
 * resting over the map reaches for the nearest one, measuring the map's box
 * once on the way in and keeping it in `held` until the pointer leaves.
 */
const pointedOf = (
  reach : Reach<string>,
  spots : readonly Spot[],
  held  : { box: DOMRect | null },
  pick  : (station: string) => void
) => ({
  onClick: (event: MouseEvent): void => {
    const spot = nearestOf(spots, event, (event.currentTarget as HTMLElement).getBoundingClientRect())
    if (spot) pick(spot.station)
  },
  onPointerenter: (event: PointerEvent): void => {
    held.box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  },
  onPointerleave: (): void => { held.box = null; reach.release() },
  onPointermove: (event: PointerEvent): void => {
    held.box ??= (event.currentTarget as HTMLElement).getBoundingClientRect()
    const spot = nearestOf(spots, event, held.box)
    if (spot) reach.hold(spot.station)
    else if (reach.pointing.value) reach.release()
  }
})

/**
 * The gauge filter's map, every gauge `roster` holds drawn on the coast and
 * nothing else, every gauge holding a pass where it names none. The picked
 * gauge is ringed and named beside it and in the map's accessible name, and
 * a pointer resting near another gauge grows a halo under it after the link
 * pause and names it clear of the picked one.
 */
export const GaugePicker = defineComponent({
  emits : { 'update:picked': (station: string) => station.length > 0 },
  name  : 'GaugePicker',
  props : {
    picked : { required: true, type: String },
    roster : { default: () => TRACING, type: Object as PropType<Roster> },
    width  : { required: true, type: Number }
  },

  setup(props, { emit }) {
    const reach = new Reach(toRef(props, 'picked'))
    const pick  = (station: string): void => { emit('update:picked', station) }
    const held  = { box: null as DOMRect | null }
    return () => {
      const { picked, roster, width } = props
      const height = Math.round(width * 0.64)
      const { shore, spots } = platedOf(width, height, roster)
      const chosen = Math.max(0, spots.findIndex(spot => spot.station === picked))
      const lit    = reach.pointing.value
      const shown  = lit && lit !== picked ? spots.find(spot => spot.station === lit) ?? null : null
      const pinned = besideOf(spots[chosen]!, spots, width, height, true)
      const ring   = { from: spots[chosen]!.x - 12, tall: 24, top: spots[chosen]!.y - 12, wide: 24 }
      const ghost  = shown ? besideOf(shown, spots, width, height, false, [ring, pinned]) : null
      const aside  = ghost !== null && crossed(ghost, pinned)
      const named  = roster.gauges.find(one => one.station === spots[chosen]!.station)?.name
                  ?? spots[chosen]!.head
      return (
        <div
          aria-label={
            `The gauges along the Maine coast, ${named} picked. Press one, `
          + 'or use the arrow keys to walk the coast'
          }
          class={
              'relative touch-pan-y overflow-hidden rounded-8 border border-rule outline-none select-none '
            + 'focus-visible:focus-ring'
          }
          data-map=''
          role='group'
          style={{ height: `${height}px`, width: `${width}px` }}
          tabindex={0}
          {...pointedOf(reach, spots, held, pick)}
          onKeydown={walked(spots, chosen, pick)}
        >
          <svg aria-hidden='true' class={['absolute inset-0 block', shown ? 'cursor-pointer' : '']}
            height={height} viewBox={`0 0 ${width} ${height}`} width={width}>
            <rect class='raised-fill-toronto-shown/14' height={height} width={width} />
            <path class='raised-fill-ink/7 raised-stroke-ink/38 stroke-0.75' d={shore} fill-rule='evenodd'
              transform={`translate(${PAD},${PAD})`} />
            {spots.map(spot => markOf(spot, spot === shown))}
            {ringOf(spots[chosen]!)}
            {leaderOf(spots[chosen]!, pinned, true, aside)}
            {shown && ghost ? leaderOf(shown, ghost, false) : null}
          </svg>
          {nameOf(spots[chosen]!, pinned, true, aside)}
          {shown && ghost ? nameOf(shown, ghost, false) : null}
        </div>
      )
    }
  }
})
