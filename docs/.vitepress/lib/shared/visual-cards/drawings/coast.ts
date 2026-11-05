import depths                                      from '../../../data/depths.json' with { type: 'json' }
import * as svg                                    from '@tidemark/kit/drawing'
import { kindOf }                                  from '../../gauges/map/coast.ts'
import * as gauges                                 from '../../gauges/map/stations.ts'
import { mix }                                     from '../../preview/elements.ts'
import { stop }                                    from '../../preview/elements.ts'
import { PLATE }                                   from '../../schedule/ring.ts'
import { type Context, type Drawing, fit, marked } from '../frame/kit.ts'

/**
 * The coast's run across the plate, from the westmost place to the eastmost,
 * its middle, and the way inland square to it.
 */
const RUN    = gauges.sites().map(site => PLATE.place(site[0]!)).toSorted((one, other) => one[0] - other[0])
const CENTER = RUN.reduce<svg.Point>(([sx, sy], [px, py]) => [sx + px / RUN.length, sy + py / RUN.length], [0, 0])
const ALONG  = [RUN.at(-1)![0] - RUN[0]![0], RUN.at(-1)![1] - RUN[0]![1]] as const
const INLAND: svg.Point = [ALONG[1] / Math.hypot(...ALONG), -ALONG[0] / Math.hypot(...ALONG)]

/**
 * The gulf's depth contours, each run of points in degrees, under the depth in
 * meters it traces.
 */
const CONTOURS = depths.depths as Readonly<Record<string, readonly (readonly number[])[][]>>

/**
 * The whole degrees of longitude and latitude the plate draws its graticule
 * on, each more than 20 of the plate's units in from its edge.
 */
const MERIDIANS = svg.range(-74, -64, 1).filter(lon => Math.abs(PLATE.project([lon, 44])[0] - PLATE.width / 2) < PLATE.width / 2 - 20)
const PARALLELS = svg.range(42, 46, 1).filter(lat => Math.abs(PLATE.project([-70, lat])[1] - PLATE.height / 2) < PLATE.height / 2 - 20)

/**
 * Each depth contour at `level` meters as a line on the plate.
 */
const contoured = (level: string): string => CONTOURS[level]!
  .map(points => svg.trail(points.map(([lon, lat]) => PLATE.project([lon!, lat!])))).join(' ')

/**
 * The land on the plate, whole along the coast and fading away inland, `scale`
 * the plate's scale on the card, its shore drawn in `stroke`.
 */
function shored({ id }: Context, scale: number, fill: string, stroke: string, width: number): string {
  const [from, to] = [70, 300].map(reach => [CENTER[0] + INLAND[0] * reach / scale, CENTER[1] + INLAND[1] * reach / scale] as const)
  const sized      = { height: PLATE.height * 3, width: PLATE.width * 3, x: -PLATE.width, y: -PLATE.height }
  return [
    svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id: id('fade'), x1: from![0], x2: to![0], y1: from![1], y2: to![1] },
      [stop(0, '#fff'), stop(1, '#fff', 0)]),
    svg.el('mask', { ...sized, id: id('band'), maskUnits: 'userSpaceOnUse' }, [svg.el('rect', { ...sized, fill: `url(#${id('fade')})` })]),
    svg.el('path', { 'd': PLATE.shore, 'fill': fill, 'fill-rule': 'evenodd', 'mask': `url(#${id('band')})` }),
    svg.el('path', { 'd': PLATE.shore, 'fill': 'none', 'stroke': stroke, 'stroke-linejoin': 'round', 'stroke-width': svg.fixed(width / scale, 3) })
  ].join('')
}

/**
 * The plate laid into `frame`: the graticule of whole degrees, the gulf's
 * depth contours, and the land, trimmed to the plate and faded out short of
 * its edges so the box never shows.
 */
function charted(context: Context, [fx, fy, fw, fh]: svg.Box, levels: readonly string[]): string {
  const { ground, id, pen } = context
  const scale  = fw / PLATE.width
  const edge   = Math.min(PLATE.width, PLATE.height) * 0.04
  const dashed = { 'stroke': pen.faint, 'stroke-dasharray': `${3 / scale} ${5 / scale}`, 'stroke-width': 1 / scale }
  return svg.el('svg', { height: svg.fixed(fh, 2), overflow: 'hidden', viewBox: `0 0 ${PLATE.width} ${PLATE.height}`, width: svg.fixed(fw, 2), x: svg.fixed(fx, 2), y: svg.fixed(fy, 2) }, [
      svg.el('filter', { height: 1.4, id: id('chart-edge'), width: 1.4, x: -0.2, y: -0.2 }, [svg.el('feGaussianBlur', { stdDeviation: svg.fixed(edge / 2, 2) })]),
      svg.el('mask', { height: PLATE.height, id: id('chart-inside'), maskUnits: 'userSpaceOnUse', width: PLATE.width, x: 0, y: 0 }, [
        svg.el('rect', { fill: '#fff', filter: `url(#${id('chart-edge')})`, height: PLATE.height - edge * 2, width: PLATE.width - edge * 2, x: edge, y: edge })
      ]),
      svg.el('g', { mask: `url(#${id('chart-inside')})` }, [
        ...MERIDIANS.map(lon => svg.el('path', { d: svg.plumb(PLATE.project([lon, 44])[0], 0, PLATE.height), ...dashed })),
        ...PARALLELS.map(lat => svg.el('path', { d: svg.level(PLATE.project([-70, lat])[1], 0, PLATE.width), ...dashed })),
        ...levels.map((level, k) => svg.el('path', {
          'd'              : contoured(level),
          'fill'           : 'none',
          'stroke'         : pen.trace,
          'stroke-linejoin': 'round',
          'stroke-opacity' : 0.5 - k * 0.08,
          'stroke-width'   : 1.1 / scale
        })),
        shored(context, scale, mix(pen.sand, ground, 0.12), mix(pen.sand, ground, 0.8), 0.9)
      ])
    ])
}

/**
 * The Two Filters as the gulf charted: the land a warm wash, the coast drawn
 * in Cashmere, the gulf's depths at 50, 100, 150, and 200 meters engraved
 * offshore from NOAA's ETOPO1, each depth lettered once, the whole under a
 * graticule of whole degrees lettered at the sheet's edge, a scale of
 * kilometers, and every place's mark.
 */
export const coast: Drawing = (box, context) => {
  const { ground, letters: { caps, said, widthOf }, pen } = context
  const frame            = fit(box, PLATE.width / PLATE.height)
  const [fx, fy, fw, fh] = frame
  const scale            = fw / PLATE.width
  const at               = ([px, py]: svg.Point): svg.Point => [fx + px * scale, fy + py * scale]
  const levels           = Object.keys(CONTOURS)
  // Each depth is lettered at its contour's point nearest a spot on the open water stepping out from the coast.
  const spots: readonly svg.Point[] = [[0.3, 0.78], [0.47, 0.6], [0.66, 0.42], [0.72, 0.64]]
  const lettered         = levels.map((level, k) => {
    const spot: svg.Point = [spots[k]![0] * PLATE.width, spots[k]![1] * PLATE.height]
    const point = at(CONTOURS[level]!.flat()
      .map(([lon, lat]) => PLATE.project([lon!, lat!]) as svg.Point)
      .reduce((best, one) => svg.distance(one, spot) < svg.distance(best, spot) ? one : best))
    const label = `${level} m`
    const lw    = widthOf(label, 'numerals', 12) + 10
    return svg.el('rect', { fill: ground, height: 18, rx: 3, width: lw, x: point[0] - lw / 2, y: point[1] - 12 })
      + said(label, [point[0], point[1] + 2], pen.trace, 12, 'numerals', 'middle')
  })
  const bar              = PLATE.reach(44, 50_000) * scale
  return [
    charted(context, frame, levels),
    ...lettered,
    ...MERIDIANS.filter(lon => Math.abs(at(PLATE.project([lon, 44]))[0] - fx - fw / 2) < fw / 2 - 30)
      .map(lon => caps(`${Math.abs(lon)}°W`, [at(PLATE.project([lon, 44]))[0] + 6, fy + 16], pen.quiet, { size: 12 })),
    ...PARALLELS.map(lat => caps(`${lat}°N`, [fx + 4, at(PLATE.project([-70, lat]))[1] - 6], pen.quiet, { size: 12 })),
    marked(context, gauges.sites().map(site => [kindOf(site), at(PLATE.place(site[0]!)), 1.15] as const)),
    svg.el('path', {
      'd'            : `M${svg.xy([fx + fw - bar - 12, fy + fh - 34])} V${svg.fmt(fy + fh - 28)} H${svg.fmt(fx + fw - 12)} V${svg.fmt(fy + fh - 34)}`,
      'fill'         : 'none',
      'stroke'       : pen.quiet,
      'stroke-width' : 1.4
    }),
    caps('50 km', [fx + fw - 12, fy + fh - 42], pen.quiet, { anchor: 'end', size: 12 }),
    caps('Depths from NOAA ETOPO1', [fx + fw - 12, fy + fh - 8], pen.quiet, { anchor: 'end', size: 12 })
  ].join('')
}
