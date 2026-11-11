import * as svg       from '@tidemark/kit/drawing'
import { type VNode } from 'vue'

import * as pass    from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS }  from '../../../lib/shared/heights/schemas.ts'
import * as palette from '../../../lib/shared/identity/palette.ts'
import { LOOK }     from '../../shared/drawn.tsx'
import { PARTS }    from './parts.ts'

/**
 * The color a sample's height takes above the pass's height.
 */
const ABOVE = palette.swatch('apricot-shown')
/**
 * The color a sample's height takes below the pass's height.
 */
const BELOW = palette.swatch('toronto-shown')

/**
 * The color a height takes on the ramp that parts at the pass's height, Toronto
 * below it and Apricot above, reaching full strength `HEIGHTS.grid.spread`
 * spreads away.
 */
function shaded(height: number, reduced: pass.Reduced): string {
  const share = (height - reduced.height) / (HEIGHTS.grid.spread * reduced.spread || 1)
  const toward = share < 0 ? BELOW : ABOVE
  return `color-mix(in srgb, ${toward} ${Math.round(svg.clamp(Math.abs(share)) * 100)}%, var(--tm-sunken))`
}

/**
 * Where a point east and north of the gauge in meters stands on the plate, the
 * circle around the gauge reaching `radius` meters.
 */
function at([east, north]: svg.Point, radius: number): svg.Point {
  const { margin, ring } = HEIGHTS.grid
  return [margin + ring + east / radius * ring, margin + ring - north / radius * ring]
}

/**
 * One usable sample, a cell on the swath's grid colored by its height, or a dot
 * where it sits past the swath's outer edge and leaves the grid, either one
 * outlined in the ink and left unfilled where the reduction drops it.
 */
function sampled(sample: pass.Sample, keep: boolean, reduced: pass.Reduced, radius: number): VNode {
  const fill     = keep
    ? { style: { fill: shaded(sample.height, reduced) } }
    : { 'class': PARTS.dropped(), 'data-dropped': '' }
  const [cx, cy] = at([sample.east, sample.north], radius)
  return Math.abs(sample.cross) > pass.PASS.edge
    ? <circle cx={svg.fmt(cx)} cy={svg.fmt(cy)} r={HEIGHTS.grid.dot} {...fill} />
    : <path d={svg.polygon(pass.cell(sample).map(corner => at(corner, radius)))} {...fill} />
}

/**
 * The ramp's key beside the circle, from the height three spreads below the
 * pass's down the bottom to three spreads above it at the top, the pass's
 * height in the middle.
 */
function key(reduced: pass.Reduced): VNode[] {
  const { key: tall, margin, ring, spread } = HEIGHTS.grid
  const x     = 2 * (margin + ring) + margin
  const reach = spread * reduced.spread
  return [
    <defs>
      <linearGradient id='tm-heights-ramp' x1={0} x2={0} y1={1} y2={0}>
        <stop offset={0} stop-color={BELOW} />
        <stop offset={0.5} stop-color='var(--tm-sunken)' />
        <stop offset={1} stop-color={ABOVE} />
      </linearGradient>
    </defs>,
    <text class={LOOK.label()} x={x} y={margin - 8}>Height above</text>,
    <text class={LOOK.label()} x={x} y={margin + 6}>the ellipsoid, m</text>,
    <rect class={PARTS.key()} fill='url(#tm-heights-ramp)' height={tall} width={14} x={x} y={margin + 20} />,
    ...[[0, reduced.height - reach], [0.5, reduced.height], [1, reduced.height + reach]].map(([share, height]) => (
        <text class={LOOK.label()} x={x + 22} y={svg.fmt(margin + 24 + tall * (1 - share!))}>
          {height!.toFixed(share === 0.5 ? 3 : 2)}
        </text>
      ))
  ]
}

/**
 * The pixel grid map, each usable sample within the radius as its cell on the
 * swath's grid around the gauge, its height colored on a ramp that parts at the
 * pass's height, beside the swath's outer edge dashed across the circle, a
 * scale bar, and the ramp's key. A pass left with too few samples to give a
 * height draws the circle and the edge alone.
 *
 * Args:
 *   selected : The samples the settings leave.
 *   reduced  : The height they give, or nothing where they give none.
 *   radius   : The search radius in meters, which the circle reaches.
 */
export function pixelGrid(selected: pass.Selected, reduced: pass.Reduced | null, radius: number): VNode {
  const { bar, gauge, margin, ring, size } = HEIGHTS.grid
  const center = margin + ring
  const [from, to] = pass.edge().map(point => at(point, radius))
  return (
    <svg
      aria-label={`The usable samples within ${(radius / 1000).toFixed(2)} km of the gauge on the swath's grid`}
      role='img'
      viewBox={`0 0 ${size + 2 * margin + 140} ${size}`}
    >
      <defs><clipPath id='tm-heights-circle'><circle cx={center} cy={center} r={ring} /></clipPath></defs>
      <circle class={PARTS.ring()} cx={center} cy={center} r={ring} />
      {reduced ? selected.usable.map((sample, place) => sampled(sample, reduced.kept[place]!, reduced, radius)) : []}
      <path class={PARTS.edge()} clip-path='url(#tm-heights-circle)' d={svg.trail([from!, to!])} />
      <circle class={PARTS.gauge()} cx={center} cy={center} r={gauge} />
      <path class={PARTS.bar()} d={svg.level(size - 8, margin, margin + ring * bar / radius)} />
      <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(margin + ring * bar / radius / 2)} y={size - 14}>
        1 km
      </text>
      <text class={LOOK.label()} text-anchor='middle' x={center} y={12}>N</text>
      {reduced ? key(reduced) : []}
    </svg>
  )
}
