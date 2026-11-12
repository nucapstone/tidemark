import * as svg       from '@tidemark/kit/drawing'
import { leastIndex } from 'd3-array'
import type { VNode } from 'vue'

import { of }                             from '../../../lib/shared/drawing/paint.ts'
import type * as found                    from '../../../lib/shared/findings/traces.ts'
import { Light }                          from '../../../lib/shared/front/aloft/light.ts'
import { stopped }                        from '../../../lib/shared/front/aloft/swaths.ts'
import { dot, ringAt }                    from '../../../lib/shared/front/cycle/marks.ts'
import { HALVES, PASSES }                 from '../../../lib/shared/schedule/passes.ts'
import { type Place, plateOf, stationOf } from './plate.tsx'

/**
 * The light the home page's plate lays across a pass's half swaths, read for
 * its fall from each half's inner edge to its outer edge.
 */
const LIGHT = new Light()

/**
 * Finds a pass's two half swaths on a plate, each as the outline the
 * schedule carries, beside the line across both through the point of the
 * track nearest the gauge at `[gx, gy]`.
 */
function halvesOf(pass: number, place: Place, [gx, gy]: svg.Point) {
  const track   = PASSES.get(pass)?.track ?? []
  const outline = HALVES.get(pass) ?? []
  const at      = ([longitude, latitude]: readonly number[]): svg.Point =>
    place({ latitude: latitude!, longitude: longitude! })
  const flown   = track.map(at)
  const nearest = leastIndex(flown, point => svg.distance(point, [gx, gy]))!
  const halves  = outline.map(ring => ({
    inner : ring.slice(0, track.length).map(at),
    outer : ring.slice(track.length).toReversed().map(at),
    shape : ring.map(at)
  }))
  return {
    across: halves.length === 2
      ? halves.map(half => [half.inner[nearest]!, half.outer[nearest]!] as const)
      : [],
    halves
  }
}

/**
 * Lays the gradient across both half swaths at the gauge, from the left
 * half's outer edge to the right's, at what the plate's light stands at each
 * share of the way across a half and clear across the gap at nadir.
 */
function acrossOf(id: string, across: readonly (readonly [svg.Point, svg.Point])[]): VNode | null {
  if (across.length !== 2) return null
  const [[leftInner, leftOuter], [rightInner, rightOuter]] =
    across as [[svg.Point, svg.Point], [svg.Point, svg.Point]]
  const width  = svg.distance(leftOuter, rightOuter) || 1
  const offset = (point: svg.Point): number => svg.distance(leftOuter, point) / width
  const shares = svg.range(0, 1, 1 / (LIGHT.laying.stops - 1))
  const lit    = [[offset(leftInner), 0], [offset(rightInner), 1]].flatMap(([inner, outer]) =>
    shares.map(share => [svg.lerp(inner!, outer!, share), LIGHT.lit(share)] as const))
  const stops  = stopped('currentColor', lit.toSorted(([one], [other]) => one - other)).join('')
  return (
    <linearGradient gradientUnits='userSpaceOnUse' id={id} innerHTML={stops}
      x1={svg.fmt(leftOuter[0])} x2={svg.fmt(rightOuter[0])} y1={svg.fmt(leftOuter[1])} y2={svg.fmt(rightOuter[1])} />
  )
}

/**
 * Draws the gauge's port as the home page's plate draws it, in the plate's
 * terrain paint: the stretch of coast about the gauge, its water lit by the
 * pass's two half swaths in the plate's light, each half's inner edge in the
 * line the plate's key names a pass reaching a gauge by, the land and the
 * shore's line over that light, and the gauge's dot, filled for an anchor
 * and open for a target, ringed where the pass reached it.
 */
export function portGlyph(trace: found.Trace, width: number, height: number): VNode {
  const plate = plateOf(width, height, 'wide', trace.station)
  const port  = plate.place(stationOf(trace.station))
  const id    = `port-light-${trace.pass}-${trace.station}`
  const { across, halves } = halvesOf(trace.pass, plate.place, port)
  return (
    <svg aria-hidden='true' class={['tr block shrink-0 overflow-hidden rounded-8', of('terrain')]}
      height={height} viewBox={`0 0 ${width} ${height}`} width={width}>
      <rect class={of('terrain-sea')} height={height} width={width} />
      <g class={of('cycle-swath')}>
        <defs>{acrossOf(id, across)}</defs>
        {halves.map(half => <path d={`${svg.trail(half.shape)}Z`} fill={`url(#${id})`} />)}
        {halves.map(half => <path class={of('cycle-key-line')} d={svg.trail(half.inner)} />)}
      </g>
      <path class={of('terrain-land')} d={plate.shore} fill-rule='evenodd' />
      <path class={[of('coast'), 'fill-none']} d={plate.shore} fill-rule='evenodd' />
      <g innerHTML={dot(stationOf(trace.station).anchor ? 'anchor' : 'target', port, 3.4)} />
      <g innerHTML={ringAt(port, 7)} />
    </svg>
  )
}
