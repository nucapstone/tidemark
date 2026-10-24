/**
 * Slide 3's gauge and the tide every part of the slide reads: the datum, the
 * sea on the tide with its swell, the piling, the arm, and the sensor, and the
 * one column h and d share.
 */
import * as svg       from '../../../../.vitepress/lib/shared/svg.ts'
import { seconds }    from '../../beats/loop.ts'
import type { Scene } from '../../beats/scene.ts'
import { H }          from '../../stage/schemas.ts'
import { pointed }    from '../../stage/svg.ts'

/**
 * The gauge as slide 3 draws it: where its column stands, the datum and the
 * sensor's face, the height between them, the water at the column a moment
 * `ago`, the swell along the sea, and the group it is drawn in with the one
 * its marks stand on.
 */
export interface Gauge {
  datumY  : number
  group   : SVGGElement
  sensorY : number
  swell   : (x: number) => number
  top     : SVGGElement
  water   : (ago?: number) => number
  x       : number
  z       : number
}

/**
 * Where the water ends when the drawing spans the frame, short of the
 * speaker's corner and its rings.
 */
export const SHORE = 1296
/**
 * Slide 3's tide, which every part reads, so the column, the bars, and the sea
 * always agree: the share of z the water stands above NAVD 88, rising and
 * falling about `mean` by `swing` over `period` seconds. Only the gap between
 * SWOT and the gauge, `gap` stage units, is drawn larger than life, so it
 * shows.
 */
export const TIDE = { gap: 40, mean: 0.43, period: 11, swing: 0.17 } as const

/**
 * The sea's little swell at `px` across, rolling slowly along it.
 */
const swellAt = (px: number): number => 4 * Math.sin(px / 70 + seconds() * 1.1)

/**
 * A gauge as slide 3 draws it: NAVD 88 from `from` to `SHORE`, the sea from
 * `sea` running on the tide with a little swell, a piling standing in it with
 * an arm holding the sensor, its face at `sensorY` over `x`, and under the face
 * the one column h and d share, h from the datum up to the water and d from
 * the face down to it, meeting wherever the water stands. The sea's points are
 * moved in place each frame.
 */
export function tideGauge(sc: Scene, x: number, datumY: number, sensorY: number, from: number): Gauge {
  const z     = datumY - sensorY
  const water = (ago = 0): number => datumY - tideShare(ago) * z
  const group = sc.g()
  const steps = Math.floor((SHORE - from) / 10) + 1
  const body  = pointed(sc.el('polyline', { class: 'tk-sea' }, group), steps + 2)
  const line  = pointed(sc.el('polyline', { class: 'tk-surface' }, group), steps)
  sc.el('line', { class: 'tk-datum', x1: from, x2: SHORE, y1: datumY, y2: datumY }, group)
  sc.text(from, datumY + 44, 'NAVD 88', 'tk-label text-cashmere-text', {}, group)
  const post = x + 74
  sc.el('line', { class: 'tk-piling', x1: post, x2: post, y1: sensorY - 51, y2: H }, group)
  sc.el('rect', {
    class  : 'tk-arm',
    height : 14,
    rx     : 7,
    width  : post - x + 42,
    x      : x - 30,
    y      : sensorY - 58
  }, group)
  sc.el('path', { class: 'tk-sensor', d: `M${x - 28} ${sensorY - 44}h56l-11 44h-34Z` }, group)
  const h = sc.el('line', { class: 'tk-col tk-col-h', x1: x, x2: x, y1: datumY, y2: datumY }, group)
  const d = sc.el('line', { class: 'tk-col tk-col-d', x1: x, x2: x, y1: sensorY, y2: sensorY }, group)
  sc.at(1, h)
  sc.at(2, d)
  body[steps]!.x     = SHORE
  body[steps]!.y     = H
  body[steps + 1]!.x = from
  body[steps + 1]!.y = H
  sc.tick(() => {
    const y = water()
    for (let k = 0; k < steps; k++) {
      const px   = from + 10 * k
      line[k]!.x = body[k]!.x = px
      line[k]!.y = body[k]!.y = y + swellAt(px)
    }
    h.y2.baseVal.value = d.y2.baseVal.value = y + swellAt(x)
  })
  return { datumY, group, sensorY, swell: swellAt, top: sc.g({}), water, x, z }
}

/**
 * The share of z the water stands above NAVD 88 `ago` seconds back on the
 * page's one clock.
 */
export const tideShare = (ago = 0): number =>
  TIDE.mean + TIDE.swing * Math.sin(svg.TAU * (seconds() - ago) / TIDE.period)
