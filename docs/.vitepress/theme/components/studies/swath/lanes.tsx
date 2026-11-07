import { clamp, fmt, formatted, level, plumb } from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { declared } from '../../../../lib/shared/identity/declared.ts'
import { LOOK } from '../../../shared/drawn.tsx'
import type { Coast } from './coast.tsx'
import type { Moves } from './moves.tsx'
import { COVERED, type Seat } from '../../../../lib/shared/schedule/swath.ts'

/**
 * The most gauges any pass covers, so the lanes keep one size whichever pass
 * is held.
 */
const ROWS = Math.max(...COVERED.map(one => one.seats.length))

/**
 * The size a lane's bar reaches its end at, either way from zero.
 */
const LIMIT = 1.25

/**
 * The eased change every dot and bar in the lanes takes.
 */
const EASE = 'cx var(--tm-time-fade) var(--tm-glide), cy var(--tm-time-fade) var(--tm-glide), d var(--tm-time-fade) var(--tm-glide), fill var(--tm-time-settle) var(--tm-glide), stroke var(--tm-time-settle) var(--tm-glide)'

/** Where an error falls along a lane, as a share of its reach either way from zero. */
const size = (value: number): number => clamp(value / LIMIT, -1, 1)

/**
 * One gauge's lane at row `y`, `wide` across and `pitch` tall: a dot for the
 * error there now and a bar back to where it stood before the last move.
 */
const laneOf = (coast: Coast, { before, switched }: Moves, seat: Seat, wide: number, pitch: number, y: number): VNode => {
  const lit = coast.reached.shown.value?.place === seat.place
  const [a, b] = [size(before.before(seat.km)), size(switched.errorAt(seat.km))].map(share => wide / 2 + share * (wide / 2 - 12)) as [number, number]
  return (
    <g
      class='cursor-pointer'
      data-gauge={seat.place.station}
      onPointerenter={() => { coast.reached.hold(seat) }}
      onPointerleave={coast.reached.release}
    >
      <rect {...formatted({ height: pitch, width: wide, y: y - pitch / 2 })} fill='transparent' />
      {lit ? <path class='pen-quiet stroke-1' d={level(y, 4, wide - 4)} /> : null}
      <path d={level(y, a, b)} stroke-linecap='round' stroke-width={4} style={{ stroke: before.hue.value, strokeOpacity: declared('opacity-55'), transition: EASE }} />
      <circle class='fill-raised stroke-quiet stroke-1' cx={fmt(a)} cy={fmt(y)} r={2.5} style={{ transition: EASE }} />
      <circle cx={fmt(b)} cy={fmt(y)} r={lit ? 4 : 3.2} style={{ fill: switched.leadAt(seat.km), transition: EASE }} />
    </g>
  )
}

/**
 * The lanes of the held pass's real gauges, `wide` by `tall` with their words,
 * one row a gauge from the swath's left edge down to its right, a dot to the
 * right raising the water.
 */
export function lanesOf(coast: Coast, moves: Moves, wide: number, tall: number): VNode {
  const panel = tall - 20
  const pitch = (panel - 20) / ROWS
  return (
    <svg class='tr block overflow-visible' data-lanes='' height={tall} width={wide}>
      <rect class='fill-sunken' height={panel} rx={6} width={wide} />
      <path class='pen-rule stroke-1' d={plumb(wide / 2, 4, panel - 4)} />
      {moves.pass.value.seats.map((seat, at) => laneOf(coast, moves, seat, wide, pitch, 10 + at * pitch + pitch / 2))}
      <text class={LOOK.label()} text-anchor='start' x={0} y={tall - 5}>Lowers the water</text>
      <text class={LOOK.label()} text-anchor='middle' x={fmt(wide / 2)} y={tall - 5}>0</text>
      <text class={LOOK.label()} text-anchor='end' x={wide} y={tall - 5}>Raises it</text>
    </svg>
  )
}
