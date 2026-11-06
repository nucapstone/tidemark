import * as paint     from '../../drawing/paint.ts'
import * as svg       from '@tidemark/kit/drawing'
import * as coast     from '../../gauges/map/coast.ts'
import { kindOf }     from '../../gauges/map/pins.ts'
import * as gauges    from '../../gauges/map/stations.ts'
import { blur, stop } from '../../preview/elements.ts'
import * as gulf      from './gulf.ts'
import { SINK }       from './ink.ts'
import { inked }      from './kit.ts'

/**
 * The first light: the terminator crosses the coast at Mount Desert Island,
 * where the sun rises first in the country from October 7 to March 6, the
 * sea west of it still in night, and on the island, where the station data
 * places the Bar Harbor gauge, the light catches as one warm point.
 */
export function first({ context: { id }, dawn, place }: gulf.Surface): gulf.Part {
  const island   = gauges.STATIONS.find(one => gauges.namesOf(one).title === 'Bar Harbor')!
  const at       = place(coast.lonLat(island))!
  const far      = svg.distance(at, dawn)
  const along    = [(at[0] - dawn[0]) / far, (at[1] - dawn[1]) / far] as const
  const west: svg.Point = along[1] > 0 ? [-along[1], along[0]] : [along[1], -along[0]]
  const [x1, y1] = [at[0] + west[0] * 6, at[1] + west[1] * 6]
  const [x2, y2] = [at[0] + west[0] * 190, at[1] + west[1] * 190]
  return {
    defs  : [
      svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id: id('night'), x1, x2, y1, y2 }, [stop(0, SINK, 0), stop(0.45, SINK, 0.5), stop(1, SINK, 0.74)]),
      svg.el('radialGradient', { cx: at[0], cy: at[1], gradientUnits: 'userSpaceOnUse', id: id('caught'), r: 15 }, [stop(0, gulf.PALE, 0.95), stop(0.3, gulf.CASHMERE, 0.7), stop(1, gulf.APRICOT, 0)])
    ],
    marks : [
      svg.el('rect', { fill: `url(#${id('night')})`, height: gulf.H, width: gulf.W }),
      svg.circle(at, 15, { fill: `url(#${id('caught')})` }),
      svg.circle(at, 1.7, { fill: gulf.PALE })
    ]
  }
}

/**
 * The network lit: every gauge the station data places stands on the coast as
 * a point of light, an anchor filled and a target ringed as the gauge map
 * marks them, each with a faint glow.
 */
export function network({ context, place }: gulf.Surface): gulf.Part {
  const { id } = context
  const sites  = gauges.sites().flatMap(site => {
    const at = place(coast.lonLat(site[0]!))
    return at ? [{ at, kind: kindOf(site) }] : []
  })
  return {
    defs  : [blur(id('lit'), 2.6)],
    marks : [
      inked(context, [
        svg.el('g', { filter: `url(#${id('lit')})`, opacity: 0.42 }, sites.map(({ at }) => svg.circle(at, 3.2, { fill: context.paints.slots.stand }))),
        ...sites.map(({ at, kind }) => svg.circle(at, kind === 'target' ? 1.9 : 2.2,
          { 'class': paint.of(kind === 'target' ? 'gauge-target' : 'gauge-anchor'), 'stroke-width': 1.1 }))
      ], { ground: gulf.PALE })
    ]
  }
}

/**
 * The North Star, which crowns the arms on Maine's flag over the motto
 * Dirigo, five-pointed as the arms draw it, standing over the limb where
 * north runs from the Gulf of Maine past the horizon.
 */
export function polar({ context: { id }, earth, north, place, radius }: gulf.Surface): gulf.Part {
  const middle = place(gulf.GULF)!
  let reach  = 0
  while (svg.distance([middle[0] + north[0] * reach, middle[1] + north[1] * reach], earth) < radius) reach += 1
  const at: svg.Point = [middle[0] + north[0] * (reach + 74), middle[1] + north[1] * (reach + 74)]
  const turn = Math.atan2(north[1], north[0])
  const star = svg.range(0, 9, 1).map(k => svg.polar(at, k % 2 ? 2.7 : 6.8, (turn + k * Math.PI / 5) / svg.DEGREE))
  return {
    defs  : [svg.el('radialGradient', { cx: at[0], cy: at[1], gradientUnits: 'userSpaceOnUse', id: id('star'), r: 22 },
      [stop(0, gulf.CASHMERE, 0.55), stop(0.35, gulf.CASHMERE, 0.16), stop(1, gulf.CASHMERE, 0)])],
    marks : [svg.circle(at, 22, { fill: `url(#${id('star')})` }), svg.el('path', { d: svg.polygon(star), fill: gulf.PALE })]
  }
}
