import lands               from '../../../data/land.json' with { type: 'json' }
import * as svg            from '@tidemark/kit/drawing'
import * as coast          from '../../gauges/map/coast.ts'
import { blur, mix, stop } from '../../preview/elements.ts'
import * as gulf           from './gulf.ts'
import { SINK }            from './ink.ts'

type Ring = readonly (readonly number[])[]

/**
 * Each waterline's distance out from the shore and its strength, the nearest
 * the strongest.
 */
const WATERLINES: readonly (readonly [number, number])[] = [[4.5, 0.42], [9, 0.26], [14.5, 0.14]]

/**
 * The land around the gulf, a dark mass under the lit sea, beyond the box the
 * site's coastline is cut to from Natural Earth's land, minor islands, and
 * lakes, and inside it from the site's own coastline, the two meeting a
 * fiftieth of a degree inside the box, its lakes open to the sea's light and
 * every coast a fine line of Cashmere lit from the dawn, over the gulf's
 * shelf of shallow water, its waterlines, and its lit shore.
 */
export function land(surface: gulf.Surface, sea: readonly (readonly [number, string])[]): gulf.Part {
  const { context: { id }, earth, place, radius, sheet, traced } = surface
  const path   = (rings: readonly Ring[]): string => rings.map(ring => svg.polygon(ring.map(([lon, lat]) => place([lon!, lat!])!))).join(' ')
  const beyond = path(lands.land)
  const lakes  = path(lands.lakes)
  const inside = traced(coast.SHORE)
  const shore  = traced(gulf.SHORE)
  const hole   = gulf.boxOf(place, [gulf.SPAN[0] + 0.02, gulf.SPAN[1] - 0.02, gulf.SPAN[2] + 0.02, gulf.SPAN[3] - 0.02], 60)
  const inset  = gulf.boxOf(place, [gulf.SPAN[0] + 0.35, gulf.SPAN[1] - 0.35, gulf.SPAN[2] + 0.3, gulf.SPAN[3] - 0.35], 20)
  const shelf  = shelved(surface, inside, shore, beyond)
  const edge   = lit(surface, inside, shore)
  return {
    defs  : [
      ...shelf.defs, ...edge.defs, blur(id('edged'), 7),
      svg.el('radialGradient', { cx: earth[0], cy: earth[1], gradientUnits: 'userSpaceOnUse', id: id('ground'), r: radius },
        sea.map(([offset, color]) => stop(offset, mix(SINK, color, 0.45)))),
      sheet('boxed', [svg.el('path', { d: inset, fill: '#fff', filter: `url(#${id('edged')})` })]),
      sheet('outside', [svg.el('rect', { fill: '#fff', height: gulf.H, width: gulf.W }), svg.el('path', { d: hole, fill: SINK })]),
      sheet('dry', [svg.el('rect', { fill: '#fff', height: gulf.H, width: gulf.W }), svg.el('path', { 'd': lakes, 'fill': SINK, 'fill-rule': 'evenodd' })])
    ],
    marks : [
      svg.el('g', { mask: `url(#${id('boxed')})` }, shelf.marks),
      svg.el('g', { mask: `url(#${id('dry')})` }, [
        svg.el('path', { d: beyond, fill: `url(#${id('ground')})`, mask: `url(#${id('outside')})` }),
        svg.el('path', { d: inside, fill: `url(#${id('ground')})` })
      ]),
      svg.el('g', { 'mask': `url(#${id('flared')})`, 'opacity': 0.6, 'stroke': gulf.CASHMERE, 'stroke-width': 0.8, ...gulf.LINE }, [
        svg.el('path', { d: beyond, mask: `url(#${id('outside')})` }),
        svg.el('path', { d: shore })
      ]),
      svg.el('g', { mask: `url(#${id('boxed')})` }, edge.marks)
    ]
  }
}

/**
 * The gulf's shore lit: a fringe of light just inside the land, and the shore
 * line over it.
 */
function lit({ context: { id } }: gulf.Surface, inside: string, shore: string): gulf.Part {
  return {
    defs  : [blur(id('fringe'), 1.4), svg.el('clipPath', { id: id('land') }, [svg.el('path', { d: inside })])],
    marks : [
      svg.el('g', { 'clip-path': `url(#${id('land')})` }, [
        svg.el('path', { d: shore, ...gulf.LINE, 'filter': `url(#${id('fringe')})`, 'opacity': 0.5, 'stroke': gulf.CASHMERE, 'stroke-width': 4 })
      ]),
      svg.el('path', { d: shore, ...gulf.LINE, 'opacity': 0.92, 'stroke': gulf.CASHMERE, 'stroke-width': 1.1 })
    ]
  }
}

/**
 * The shelf along the gulf's shore, shallow water lit along the coast, and the
 * waterlines a chart engraves over it, each a band of a mask with its outer
 * edge drawn and its inner part cut away, from the outermost in, with the land
 * cut from the whole in the dark sink, dark enough that a mask shows nothing
 * through it.
 */
function shelved({ context: { id }, sheet }: gulf.Surface, inside: string, shore: string, beyond: string): gulf.Part {
  const rings = WATERLINES.toReversed().flatMap(([out, strength]) => [
    svg.el('path', { d: shore, ...gulf.LINE, 'stroke': '#fff', 'stroke-opacity': strength, 'stroke-width': svg.fixed(out * 2 + 1.1, 2) }),
    svg.el('path', { d: shore, ...gulf.LINE, 'stroke': SINK, 'stroke-width': svg.fixed(out * 2 - 1.1, 2) })
  ])
  const cut   = [inside, beyond].map(d => svg.el('path', { d, fill: SINK }))
  return {
    defs  : [
      blur(id('soft'), 7),
      sheet('sea', [svg.el('rect', { fill: '#fff', height: gulf.H, width: gulf.W }), ...cut]),
      sheet('lines', [...rings, ...cut])
    ],
    marks : [
      svg.el('g', { mask: `url(#${id('sea')})` }, [
        svg.el('path', { d: shore, ...gulf.LINE, 'filter': `url(#${id('soft')})`, 'opacity': 0.34, 'stroke': gulf.MID, 'stroke-width': 22 })
      ]),
      svg.el('rect', { fill: gulf.SKY, height: gulf.H, mask: `url(#${id('lines')})`, width: gulf.W })
    ]
  }
}
