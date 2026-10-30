import * as svg            from '@tidemark/kit/drawing'
import { greatest, range } from 'd3-array'

import type { Flight }            from '../cycle/flight.ts'
import { type Lighting, between } from '../cycle/frame.ts'
import { pointing }               from '../cycle/marks.ts'
import type { Named }             from '../cycle/plate.ts'
import type { Ground }            from './ground.ts'
import { Lit }                    from './lit.ts'

/**
 * How the grid take sets a pass: `columns` points across each half swath, and
 * the pass's number `type` pixels high ending `beside` pixels short of the
 * track, beside the arrow the card draws pointing the way the pass flies,
 * `arrow` pixels across and `beside` pixels past it, set in the gap at nadir
 * at the lowest point of the track at least `margin` pixels inside the part of
 * the plate a drawing shows, `key` pixels further from its right edge, where
 * the widget's key stands, and `clear` pixels from every place, ringed in a
 * halo `halo` pixels wide.
 */
interface Gridding {
  arrow   : number
  beside  : number
  clear   : number
  columns : number
  halo    : number
  key     : number
  margin  : number
  type    : number
}

export const GRIDDING: Gridding = {
  arrow   : 8,
  beside  : 2,
  clear   : 30,
  columns : 10,
  halo    : 3,
  key     : 36,
  margin  : 28,
  type    : 11
}

/**
 * A take whose craft draws each pass's two half swaths as a grid of points
 * over the sea alone, as far apart along the track as across it. The land
 * lies over the grid, leaving the shore's pen line and the places on it clear,
 * and the pass is named in the gap at nadir, on its dashed track, by the
 * number its pin carries on the ruler and an arrow the way it flies, in place
 * of the fan.
 */
export class Gridded extends Lit {
  readonly gridding : Gridding
  readonly paint    = 'grid'

  constructor(gridding: Gridding = GRIDDING) {
    super()
    this.gridding = gridding
  }

  swaths(lighting: Lighting, names: Named): string {
    const masked      = seaOf(names)
    const { columns } = this.gridding
    const shares      = range(columns + 1).map(column => column / columns)
    const lit         = this.lighted(lighting, (flight, ground, enter, leave) => {
      const points = ground.rows(enter, leave, ground.width / columns)
        .flatMap(([from, to]) => shares.map(across => `M${svg.xy(between(from, to, across))}h0`)).join('')
      const rims   = ground.edges(enter, leave).map(([, outer]) => svg.trail(outer)).join(' ')
      return [
        svg.el('g', { mask: `url(#${masked})` }, [
          svg.el('path', { class: 'tm-cycle-points', d: points }),
          svg.el('path', { class: 'tm-cycle-rim', d: rims })
        ]),
        this.#named(flight, ground, lighting)
      ]
    })
    return lit.length > 0 ? this.painted([svg.el('defs', {}, [sea(lighting, names)]), ...lit]) : ''
  }

  /**
   * Draws nothing over the widget, since the pass's number in its gap ties it
   * to its pin.
   */
  tied(): string {
    return ''
  }

  /**
   * The pass's number and the arrow pointing the way it flies, in the gap at
   * nadir at the lowest point of its track at least the margin inside the part
   * of the plate a drawing shows and clear of every place.
   */
  #named(flight: Flight, ground: Ground, { layout, network }: Lighting): string {
    const { arrow, beside, clear, halo, key, margin, type } = this.gridding
    const { unit }                                          = layout
    const { height, top }                                   = layout.shown
    const [inset, apart, right] = [margin * unit, clear * unit, network.plate.width - (margin + key) * unit]
    const placed = network.places.map(place => network.plate.at(place))
    const open   = ([x, y]: svg.Point): boolean =>
      x > inset && x < right && y > top + inset && y < top + height - inset
      && placed.every(at => svg.distance(at, [x, y]) > apart)
    const lowest = greatest(ground.track.filter(open), ([, y]) => y)
    if (!lowest) return ''
    const [x, y] = lowest
    const across = arrow * unit
    const corner = [x + beside * unit, y - (type * unit + across) / 2] as const
    return svg.el('g', { 'class': 'tm-cycle-named', 'stroke-width': svg.fixed(halo * unit, 2) }, [
      svg.words(String(flight.number), {
        'font-size'   : svg.fixed(type * unit, 2),
        'text-anchor' : 'end',
        'x'           : svg.fmt(x - beside * unit),
        'y'           : svg.fmt(y)
      }),
      svg.el('g', { transform: `translate(${svg.xy(corner)}) scale(${svg.fixed(across / 12, 4)})` }, [
        pointing(flight.north)
      ])
    ])
  }
}

/**
 * The id of the mask laying the land over the grid, after the drawing's shore.
 */
const seaOf = ({ shore }: Named): string => `${shore}-sea`

/**
 * The mask laying the land over the grid across the part of the plate a
 * drawing shows, the shore it reads under the id `names` gives it.
 */
function sea({ layout: { shown: { height, top } }, network: { plate } }: Lighting, names: Named): string {
  const bounds = { height, width: plate.width, x: 0, y: top }
  return svg.el('mask', { ...bounds, id: seaOf(names), maskUnits: 'userSpaceOnUse' }, [
    svg.el('rect', { ...bounds, fill: '#fff' }),
    svg.el('use', { fill: '#000', href: `#${names.shore}` })
  ])
}
