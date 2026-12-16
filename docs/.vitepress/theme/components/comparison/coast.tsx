import { type Point, distance, fmt } from '@tidemark/kit/drawing'
import { type VNode }                from 'vue'

import { GAUGES, GOAL, type Gauge, REACH, stepOf } from '../../../lib/shared/comparison/gauges.ts'
import { targetAt }                                from '../../../lib/shared/comparison/passes.ts'
import { SHORE, mapping }                          from '../../../lib/shared/gauges/map/coast.ts'
import { LOOK }                                    from '../../shared/drawn.tsx'
import type { Take }                               from './picked.ts'
import { GLIDE, STEPS, cm, partOf, placed }        from './parts.tsx'

/**
 * The longest stem a median draws on the coast, in pixels, at the reach, and
 * how many pixels of stem a centimeter of median draws.
 */
const STEM = 46
const PER  = STEM / REACH

/**
 * A plate of the coast north up: the land's outline, each gauge's pin,
 * pushed apart until none sits nearer than the plate's `apart`, and the
 * radius a press reaches around each pin, halfway to the nearest other pin
 * and never past half of `apart`.
 */
interface Plate {
  land    : string
  pins    : readonly Point[]
  reaches : readonly number[]
}

const PLATES = new Map<string, Plate>()

/**
 * The plate `width` by `height` pixels, `margin` kept at its edges and its
 * pins `apart` pixels apart, laid out once for each size.
 */
function plateOf(width: number, height: number, margin: number, apart: number): Plate {
  const key  = `${width}x${height}x${margin}x${apart}`
  const kept = PLATES.get(key)
  if (kept) return kept
  const { place, trace } = mapping(GAUGES.map(one => one.where), { height, margin, width })
  const pins             = GAUGES.map(one => [...place(one.where)] as [number, number])
  for (let round = 0; round < 60; round++) {
    for (const [index, one] of pins.entries()) {
      for (const other of pins.slice(index + 1)) {
        const [dx, dy] = [other[0] - one[0] || 0.01, other[1] - one[1]]
        const far = Math.hypot(dx, dy) || 0.01
        if (far >= apart) continue
        const push = (apart - far) / 2 / far
        one[0] -= dx * push
        one[1] -= dy * push
        other[0] += dx * push
        other[1] += dy * push
      }
    }
  }
  const reaches = pins.map(one => Math.min(apart, ...pins.filter(other => other !== one).map(other => distance(one, other))) / 2)
  const plate   = { land: trace(SHORE), pins, reaches }
  PLATES.set(key, plate)
  return plate
}

/**
 * A gauge's mark of radius `r` at the origin, a square where it is an anchor
 * and a dot where it is a target, so a drawing moves it by its transform.
 */
const markOf = (one: Gauge, r: number, hue: string): VNode => one.anchor
  ? <rect class={hue} height={fmt(r * 1.8)} rx={1.5} width={fmt(r * 1.8)} x={fmt(-r * 0.9)} y={fmt(-r * 0.9)} />
  : <circle class={hue} r={fmt(r)} />

/**
 * The key in the plate's corner `w` by `h`: the stem the goal draws and the
 * stem the reach draws.
 */
const keyOf = (w: number, h: number): VNode => (
  <g transform={`translate(${fmt(w - 20)} ${fmt(h - 18)})`}>
    {([[GOAL, ''], [REACH, 'opacity-40']] as const).map(([size, faint]) => (
      <g>
        <line class={['stroke-ink stroke-1', faint]} x1={0} x2={0} y1={0} y2={fmt(-size * PER)} />
        <line class={['stroke-ink stroke-1', faint]} x1={-4} x2={4} y1={fmt(-size * PER)} y2={fmt(-size * PER)} />
        <text class={LOOK.label()} text-anchor='end' x={-8} y={fmt(-size * PER + 4)}>{`${size} cm`}</text>
      </g>
    ))}
  </g>
)

/**
 * The coast `w` by `h` pixels, `margin` kept at its edges and its pins
 * `apart` pixels apart, each gauge's pin with a stem up where SWOT reads
 * above the gauge and down where below, as long as its median out to the
 * reach and broken at its end past it, pin and stem in the hue of the
 * median's step and set off from the land by a hairline of the ground, and
 * one ring gliding from pin to pin. A press inside the reach of a pin that
 * stands for a target picks that target.
 */
function coastOf(take: Take, w: number, h: number, margin: number, apart: number): VNode {
  const plate    = plateOf(w, h, margin, apart)
  const [rx, ry] = plate.pins[GAUGES.findIndex(one => take.picked.shows(one.station))]!
  return (
    <svg aria-label='Each gauge on the coast with its median residual' class='block overflow-hidden rounded-6' height={fmt(h)} role='group' width={fmt(w)}>
      <g class='pointer-events-none'>
        <rect class='tr-coast-sea' height={fmt(h)} width={fmt(w)} />
        <rect class='veil-toronto-shown/10' height={fmt(h)} width={fmt(w)} />
        <path class='tr-coast-land' d={plate.land} />
        <path class='fill-none stroke-ink stroke-1 opacity-30' d={plate.land} stroke-linejoin='round' />
      </g>
      {GAUGES.map((one, index) => {
        const [x, y] = plate.pins[index]!
        const on     = take.picked.shows(one.station)
        const pick   = targetAt(one.station) ? take.picked.pressing(one.station) : {}
        const step   = STEPS[stepOf(one.median)]
        const up     = one.median > 0 ? -1 : 1
        const tip    = up * Math.max(Math.min(REACH, Math.abs(one.median)) * PER, 0.01)
        return (
          <g class={targetAt(one.station) ? 'cursor-pointer' : undefined} data-station={one.station} transform={`translate(${fmt(x)} ${fmt(y)})`} {...pick}>
            <g class='pointer-events-none'>
              <line class={[step.pen, on ? 'stroke-3' : 'stroke-2', 'duration-settle ease-glide motion-safe:transition-[stroke-width]']} x1={0} x2={0} y1={0} y2={fmt(tip)} />
              {Math.abs(one.median) > REACH && [3, 7].map(back => <line class={[step.pen, 'stroke-2']} x1={-4} x2={4} y1={fmt(tip - up * back)} y2={fmt(tip - up * (back - 2))} />)}
              <g class={GLIDE} style={placed(0, 0, on ? 1.25 : 1)}>{markOf(one, 4.5, `${step.fill} stroke-raised stroke-1`)}</g>
            </g>
            <circle class='fill-transparent' data-part='hit' r={fmt(plate.reaches[index]!)} />
          </g>
        )
      })}
      <circle class={['pointer-events-none fill-none stroke-ink stroke-2', GLIDE]} r={10} style={placed(rx, ry)} />
      {keyOf(w, h)}
    </svg>
  )
}

/**
 * The coast's card, `width` pixels across, whose pins pick a target.
 */
export const coastCard = (take: Take, look: { narrow: boolean, width: number }): VNode =>
  partOf('Up: SWOT higher', null, coastOf(take, look.width, look.narrow ? 300 : 240, look.narrow ? 50 : 40, look.narrow ? 12 : 14), null, true)

/**
 * Every gauge's numbers as a table, from the gauge nearest zero outward.
 */
export const tableOf = (): VNode[] => [
  <table>
    <thead>
      <tr>{['Gauge', 'Median', 'MAD', 'Passes'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {GAUGES.toSorted((a, b) => Math.abs(a.median) - Math.abs(b.median)).map(one => (
        <tr>
          <td>{one.label}</td>
          <td>{cm(one.median)}</td>
          <td>{cm(one.mad, false)}</td>
          <td>{one.passes}</td>
        </tr>
      ))}
    </tbody>
  </table>
]
