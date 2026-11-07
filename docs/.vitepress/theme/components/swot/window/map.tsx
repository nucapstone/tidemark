import { DEGREE, fmt, polygon } from '@tidemark/kit/drawing'
import { geoMercator, geoPath } from 'd3-geo'
import type { VNode } from 'vue'

import { opacityOf } from '../../../../lib/shared/drawing/paint.ts'

import { SHORE } from '../../../../lib/shared/gauges/map/coast.ts'
import { GAUGES, INNER, MIDDLE, PASS, PROBES, RUN, SEARCH, STRETCH, TO_KM, WINDOW, counted } from '../../../../lib/shared/schedule/window.ts'
import { PARTS, type Phases } from './parts.ts'

const BOUNDS = { east: -65.2, north: 46, south: 42.45, west: -69.6 }

/** The coast at one size, and how a place along and across the pass falls on it. */
export interface Mapped {
  height : number
  perKm  : number
  place  : (along: number, across: number) => readonly [number, number]
  shore  : string
  width  : number
}

/**
 * The coast of Maine projected `width` by `height`, with the pass's track as
 * the line places are read along, in kilometers from its first point.
 */
export const mapOf = (width: number, height: number): Mapped => {
  const projection = geoMercator().fitExtent(
    [[6, 6], [width - 6, height - 6]],
    { coordinates: [[BOUNDS.west, BOUNDS.south], [BOUNDS.east, BOUNDS.north]], type: 'MultiPoint' }
  )
  const [lon0, lat0] = PASS.track[0]!
  const [lon1, lat1] = PASS.track.at(-1)!
  const [x0, y0] = projection([lon0, lat0])!
  const [x1, y1] = projection([lon1, lat1])!
  const km = Math.hypot((lon1 - lon0) * Math.cos((lat0 + lat1) / 2 * DEGREE), lat1 - lat0) * TO_KM
  const ux = (x1! - x0!) / km
  const uy = (y1! - y0!) / km
  return {
    height,
    perKm : Math.hypot(ux, uy),
    place : (along, across) => [x0! + ux * along - uy * across, y0! + uy * along + ux * across],
    shore : geoPath(projection).digits(1)(SHORE) ?? '',
    width
  }
}

/** The stretch of the pass from `from` to `to` along it and `a0` to `a1` across it. */
const polygonOf = ({ place }: Mapped, from: number, to: number, a0: number, a1: number): string =>
  polygon([place(from, a0), place(to, a0), place(to, a1), place(from, a1)])

/** The mark `mark` draws at each gauge. */
const atGauges = ({ place }: Mapped, mark: (x: string, y: string) => VNode): VNode[] =>
  GAUGES.map(gauge => {
    const [x, y] = place(gauge.along, gauge.across)
    return mark(fmt(x), fmt(y))
  })

/**
 * The map of the search as far as `phases` has come: the swath and each
 * gauge's reach in gray, the probes counted lit, the run's rows and the stretch
 * within reach, then the window, under the clip `reach` names.
 */
export const mapDrawingOf = (mapped: Mapped, { first, second, third }: Phases, reach: string): VNode => {
  const { height, perKm, place, shore, width } = mapped
  const front  = STRETCH.from + first * (STRETCH.to - STRETCH.from)
  const shown  = PROBES.filter(along => along <= front)
  const rows   = RUN.from + second * (RUN.to - RUN.from)
  const dots   = (keep: (along: number) => boolean, across: number): string =>
    shown.filter(keep).map(along => { const [x, y] = place(along, across); return `M${fmt(x)} ${fmt(y)}h0` }).join('')
  const halves = [INNER, -SEARCH.outer].map(a0 => polygonOf(mapped, RUN.from, rows, a0, a0 + SEARCH.outer - INNER))
  return (
    <svg aria-label={`Pass ${SEARCH.moved.pass} on the coast of Maine, the search sweeping up it`} class={PARTS.plate()} height={height} width={width}>
      <defs>
        <clipPath id={reach}>{atGauges(mapped, (x, y) => <circle cx={x} cy={y} r={fmt(SEARCH.near * perKm)} />)}</clipPath>
      </defs>
      <rect class={PARTS.sea()} height={height} width={width} />
      <path class={PARTS.land()} d={shore} fill-rule='evenodd' />
      <path class={PARTS.swath()} d={polygonOf(mapped, STRETCH.from, STRETCH.to, INNER, SEARCH.outer)} />
      <path class={PARTS.swath()} d={polygonOf(mapped, STRETCH.from, STRETCH.to, -SEARCH.outer, -INNER)} />
      {atGauges(mapped, (x, y) => <circle class={PARTS.ring()} cx={x} cy={y} r={fmt(SEARCH.near * perKm)} />)}
      {second > 0 ? halves.map(d => <path class={PARTS.fill()} d={d} />) : null}
      {second > 0 ? halves.map(d => <path class={PARTS.within()} clip-path={`url(#${reach})`} d={d} />) : null}
      {[-MIDDLE, MIDDLE].map(across => (
        <g>
          <path class={PARTS.probe()} d={dots(along => !counted(along), across)} stroke-linecap='round' />
          <path class={PARTS.lit()} d={dots(along => counted(along), across)} stroke-linecap='round' />
        </g>
      ))}
      {third > 0 ? <path class={PARTS.window()} d={polygonOf(mapped, WINDOW.from, WINDOW.to, -WINDOW.left, WINDOW.right)} opacity={opacityOf(third)} /> : null}
      {atGauges(mapped, (x, y) => <circle class={PARTS.pin()} cx={x} cy={y} r={3.5} />)}
    </svg>
  )
}
