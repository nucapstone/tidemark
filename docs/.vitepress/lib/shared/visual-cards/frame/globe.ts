import { type GeoPermissibleObjects, geoOrthographic, geoPath } from 'd3-geo'

import * as svg                  from '@tidemark/kit/drawing'
import { mix, stop }             from '../../preview/elements.ts'
import * as gulf                 from './gulf.ts'
import { NIGHT, SINK }           from './ink.ts'
import type { Context }          from './kit.ts'
import { land }                  from './land.ts'
import { first, network, polar } from './signs.ts'

/**
 * The air's depth over the limb, how far past the drawing's box the Earth
 * begins, and how far on from there it stands whole.
 */
const AIR      = 170
const CLEAR    = 30
const FADE     = 150
/**
 * The limb's radius on the card and its turn, the globe the coast is laid on,
 * whose limb meets the drawn one under the craft, and how far in from that
 * limb the gulf stands.
 */
const RADIUS   = 1100
const SPHERE   = 3600
const INWARD   = 125
const TILT     = 12

/**
 * The sea from the night side out to the limb, by the share of the Earth's
 * radius each tone stands at: night toward the middle, where the title block
 * stands, deep blue beneath the dawn, and lit brightest along the limb.
 */
const SEA = ([[330, mix(SINK, NIGHT, 0.45)], [210, mix(gulf.DEEP, NIGHT, 0.28)], [110, mix(gulf.DEEP, NIGHT, 0.7)],
  [42, mix(gulf.MID, gulf.DEEP, 0.55)], [12, gulf.MID], [0, gulf.SKY]] as const).map(([depth, color]) => [(RADIUS - depth) / RADIUS, color] as const)

const both = (one: gulf.Part, other: gulf.Part): gulf.Part => ({ defs: [...one.defs, ...other.defs], marks: [...one.marks, ...other.marks] })

/**
 * The Earth seen at dawn from the craft standing at `at`, its limb under the
 * craft and its middle on the night side beneath the column: the sea lit
 * brightest along the limb and night toward the middle, the air in layers
 * along the limb, the sun's glint drawn out along it, the land around the
 * Gulf of Maine, and the first light, the gauges, and the North Star, the
 * whole beginning clear of the drawing, whose box ends at `from`.
 */
/**
 * The dawn's light: the flare it casts across the card, read as a mask, the
 * sun's glint on the sea drawn out along the limb as the Earth's curve
 * foreshortens it, and the dawn itself.
 */
function lit({ context: { id }, dawn, sheet }: gulf.Surface): string[] {
  return [
      svg.el('radialGradient', { cx: dawn[0], cy: dawn[1], gradientUnits: 'userSpaceOnUse', id: id('flare'), r: 760 },
        [stop(0, '#fff', 1), stop(0.3, '#fff', 0.72), stop(1, '#fff', 0.12)]),
      sheet('flared', [svg.el('rect', { fill: `url(#${id('flare')})`, height: gulf.H, width: gulf.W })]),
      svg.el('radialGradient', {
        cx                : dawn[0],
        cy                : dawn[1],
        gradientTransform : `translate(${svg.xy(dawn)}) rotate(${-TILT}) scale(1.5 0.55) translate(${svg.xy([-dawn[0], -dawn[1]])})`,
        gradientUnits     : 'userSpaceOnUse',
        id                : id('glint'),
        r                 : 300
      }, [stop(0, gulf.CASHMERE, 0.72), stop(0.3, gulf.APRICOT, 0.26), stop(1, gulf.APRICOT, 0)]),
      svg.el('radialGradient', { cx: dawn[0], cy: dawn[1], gradientUnits: 'userSpaceOnUse', id: id('dawn'), r: 90 },
        [stop(0, gulf.PALE, 0.95), stop(0.35, gulf.CASHMERE, 0.6), stop(1, gulf.APRICOT, 0)])
  ]
}

/**
 * Where the Earth stands on a card for the craft standing at `at`: its limb
 * under the craft and turned with it, its middle on the night side beneath the
 * column, the dawn along the limb, and the coast laid on a globe of its own
 * whose limb meets the drawn one under the craft.
 */
function surfaceOf(context: Context, at: svg.Point): gulf.Surface {
  const { id }  = context
  const limb: svg.Point  = [at[0], at[1] + 10]
  const centered = (r: number): svg.Point => [limb[0] + r * Math.sin(TILT * svg.DEGREE), limb[1] + r * Math.cos(TILT * svg.DEGREE)]
  const earth    = centered(RADIUS)
  const dawn: svg.Point  = [limb[0] + 34 * Math.cos(TILT * svg.DEGREE), limb[1] - 34 * Math.sin(TILT * svg.DEGREE)]
  const away     = Math.asin(1 - INWARD / SPHERE) / svg.DEGREE
  const laid     = geoOrthographic().scale(SPHERE).translate(centered(SPHERE) as [number, number]).rotate([-gulf.GULF[0], away - gulf.GULF[1], 0]).angle(TILT).clipAngle(90)
  const place    = (point: readonly [number, number]): svg.Point | null => laid(point as [number, number]) as svg.Point | null
  const [g0, g1] = [place(gulf.GULF), place([gulf.GULF[0], gulf.GULF[1] + 1])] as [svg.Point, svg.Point]
  const degree   = svg.distance(g0, g1)
  const north: svg.Point = [(g1[0] - g0[0]) / degree, (g1[1] - g0[1]) / degree]
  const sheet    = (name: string, children: readonly string[]): string =>
    svg.el('mask', { height: gulf.H, id: id(name), maskUnits: 'userSpaceOnUse', width: gulf.W, x: 0, y: 0 }, children)
  const traced   = (shape: GeoPermissibleObjects): string => geoPath(laid)(shape) ?? ''
  return { context, dawn, earth, north, place, radius: RADIUS, sheet, traced }
}

export function globe(context: Context, at: svg.Point, from: number): gulf.Part {
  const surface = surfaceOf(context, at)
  const { dawn, earth, sheet } = surface
  const { id }  = context
  const height   = (rise: number): number => (RADIUS + rise) / (RADIUS + AIR)
  const ground   = land(surface, SEA)
  const signs    = both(first(surface), network(surface))
  const sky      = polar(surface)
  return {
    defs  : [
      svg.el('radialGradient', { cx: earth[0], cy: earth[1], gradientUnits: 'userSpaceOnUse', id: id('disc'), r: RADIUS },
        SEA.map(([offset, color]) => stop(offset, color))),
      svg.el('radialGradient', { cx: earth[0], cy: earth[1], gradientUnits: 'userSpaceOnUse', id: id('air'), r: RADIUS + AIR }, [
        stop(height(-0.5), gulf.APRICOT, 0), stop(height(0), gulf.APRICOT, 0.95), stop(height(9), gulf.CASHMERE, 0.82), stop(height(20), gulf.PALE, 0.46),
        stop(height(40), gulf.SKY, 0.4), stop(height(90), gulf.MID, 0.15), stop(1, gulf.MID, 0)
      ]),
      ...lit(surface),
      svg.el('clipPath', { id: id('globe') }, [svg.circle(earth, RADIUS)]),
      ...ground.defs,
      svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id: id('apart'), x1: from + CLEAR, x2: from + CLEAR + FADE, y1: 0, y2: 0 },
        [stop(0, '#fff', 0), stop(1, '#fff', 1)]),
      sheet('clear', [svg.el('rect', { fill: `url(#${id('apart')})`, height: gulf.H, width: gulf.W })]),
      ...signs.defs,
      ...sky.defs
    ],
    marks : [
      svg.el('g', { mask: `url(#${id('clear')})` }, [
        ...sky.marks,
        svg.el('g', { mask: `url(#${id('flared')})` }, [svg.circle(earth, RADIUS + AIR, { fill: `url(#${id('air')})` })]),
        svg.circle(earth, RADIUS, { fill: `url(#${id('disc')})` }),
        svg.el('g', { 'clip-path': `url(#${id('globe')})` }, [
          svg.circle(dawn, 420, { fill: `url(#${id('glint')})` }),
          ...ground.marks,
          ...signs.marks
        ]),
        svg.el('g', { mask: `url(#${id('flared')})` }, [svg.circle(earth, RADIUS, { 'fill': 'none', 'stroke': gulf.PALE, 'stroke-width': 1.6 })]),
        svg.circle(dawn, 90, { fill: `url(#${id('dawn')})` })
      ])
    ]
  }
}
