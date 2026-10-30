import * as svg          from '@tidemark/kit/drawing'
import { smoothstep }    from '@tidemark/kit/drawing'
import { groups, range } from 'd3-array'

import { of }                     from '../../drawing/paint.ts'
import type { Flight }            from '../cycle/flight.ts'
import { type Lighting, between } from '../cycle/frame.ts'
import { ARROW, pointing }        from '../cycle/marks.ts'
import type { Named }             from '../cycle/plate.ts'
import { Aloft }                  from './aloft.ts'
import { Ground }                 from './ground.ts'

/**
 * How the grid sets a pass: `columns` points across each half swath, each
 * `point` pixels across, and the pass's number `type` pixels high ending
 * `beside` pixels short of the track, beside the arrow the card draws pointing
 * the way the pass flies, `arrow` pixels across and `beside` pixels past it,
 * set in the gap at nadir at the lowest point of the track at least `margin`
 * pixels inside the part of the plate a drawing shows, `key` pixels further
 * from its right edge, where the widget's key stands, and `clear` pixels from
 * every place, ringed in a halo `halo` pixels wide. A point's ink and size each
 * step by a `levels`th, and a point standing at less than `least` of its ink
 * stands unlit.
 */
interface Gridding {
  arrow   : number
  beside  : number
  clear   : number
  columns : number
  halo    : number
  key     : number
  least   : number
  levels  : number
  margin  : number
  point   : number
  type    : number
}

export const GRIDDING: Gridding = {
  arrow   : 8,
  beside  : 2,
  clear   : 30,
  columns : 10,
  halo    : 3,
  key     : 36,
  least   : 0.2,
  levels  : 8,
  margin  : 28,
  point   : 2.25,
  type    : 11
}

/**
 * How a take lights the grid's points across a pass's lit stretch, by how far
 * each row stands behind the stretch's front, from 0 there to 1 at its back.
 * Their ink falls by `fade` of itself from the front to the back, and their
 * size swells `swell` of itself past their own at the front, settling back to
 * it over `settle` of the stretch.
 */
interface Glowing {
  fade   : number
  settle : number
  swell  : number
}

/**
 * Each way a take lights the grid's points: `even`, every point at its full
 * ink and size, `wake`, fading behind the front, and `swell`, swelling as the
 * front reaches them.
 */
export const GLOWS = {
  even  : { fade: 0, settle: 0.15, swell: 0 },
  swell : { fade: 0, settle: 0.15, swell: 1 },
  wake  : { fade: 1, settle: 0.15, swell: 0 }
} as const satisfies Readonly<Record<string, Glowing>>

/**
 * How a row of points stands lit, as a share of its full ink and of its own
 * size, each stepped.
 */
interface Glow {
  ink  : number
  size : number
}

/**
 * A row of points across a pass's half swaths, how far along the track it
 * stands, beside how it stands lit.
 */
interface Row {
  at   : number
  glow : Glow
}

/**
 * The stretch of a pass's track whose points stand lit at one moment, from
 * `from` to `to` along it, beside the pass's ground and each row lit.
 */
interface Swept {
  from   : number
  ground : Ground
  rows   : readonly Row[]
  to     : number
}

/**
 * A take whose craft draws each pass's two half swaths as a grid of points
 * over the sea alone, as far apart along the track as across it, lit over a
 * stretch that sweeps over the coast as the pass flies. The stretch runs as
 * long as the track's run across the part of the plate a drawing shows,
 * sweeping on from where the pass enters that part as its lines set off and
 * off past where it leaves as its last ring lands, its points lit as the take's
 * `glowing` sets. The land lies over the grid, leaving the shore's pen line and
 * the places on it clear, and the pass is named in the gap at nadir, on its
 * dashed track, by the number its pin carries on the ruler and an arrow the way
 * it flies, in place of the fan.
 */
export class Gridded extends Aloft {
  readonly glowing  : Glowing
  readonly gridding : Gridding
  readonly paint    = 'grid'

  constructor(glowing: Glowing = GLOWS.even, gridding: Gridding = GRIDDING) {
    super()
    this.glowing  = glowing
    this.gridding = gridding
  }

  /**
   * Lights a row of points standing `depth` of the way back from the lit
   * stretch's front to its back.
   */
  glow(depth: number): Glow {
    const { fade, settle, swell } = this.glowing
    const { levels }              = this.gridding
    const stepped                 = (share: number): number => Math.round(share * levels) / levels
    return {
      ink  : stepped(1 - fade * smoothstep(depth)),
      size : stepped(1 + swell * (1 - smoothstep(depth / settle)))
    }
  }

  swaths(lighting: Lighting, names: Named): string {
    const masked = `url(#${seaOf(names)})`
    const lit    = lighting.network.flights.flatMap(flight => {
      const swept = this.#swept(flight, lighting)
      if (!swept) return []
      const { from, ground, to } = swept
      const rims                 = ground.rims(from, to).map(rim => svg.trail(rim)).join(' ')
      return [this.passed(flight, [
        svg.el('path', { class: of('track'), d: svg.trail(ground.tracked(from, to)) }),
        svg.el('g', { mask: masked }, [
          ...this.#points(swept),
          svg.el('path', { class: 'tm-cycle-rim', d: rims })
        ]),
        this.#named(flight, swept, lighting)
      ])]
    })
    return lit.length > 0 ? this.painted([svg.el('defs', {}, [sea(lighting, names)]), ...lit]) : ''
  }

  /**
   * The pass's number and the arrow pointing the way it flies, in the gap at
   * nadir at the lowest point of its track at least the margin inside the part
   * of the plate a drawing shows and clear of every place, while the pass is
   * the one flying and its lit stretch reaches that point.
   */
  #named(flight: Flight, { from, ground, to }: Swept, { cycle, layout, network }: Lighting): string {
    if (flight !== cycle.flying) return ''
    const { arrow, beside, clear, halo, key, margin, type } = this.gridding
    const { unit }                                          = layout
    const { height, top }                                   = layout.shown
    const [inset, apart, right] = [margin * unit, clear * unit, network.plate.width - (margin + key) * unit]
    const placed = network.places.map(place => network.plate.at(place))
    const open   = ([x, y]: svg.Point): boolean =>
      x > inset && x < right && y > top + inset && y < top + height - inset
      && placed.every(at => svg.distance(at, [x, y]) > apart)
    const lowest = ground.lowest(open)
    if (!lowest || lowest.at < from || lowest.at > to) return ''
    const [x, y] = lowest.point
    const across = arrow * unit
    const corner = [x + beside * unit, y - (type * unit + across) / 2] as const
    return svg.el('g', { 'class': 'tm-cycle-named', 'stroke-width': svg.fixed(halo * unit, 2) }, [
      svg.words(String(flight.number), {
        'font-size'   : svg.fixed(type * unit, 2),
        'text-anchor' : 'end',
        'x'           : svg.fmt(x - beside * unit),
        'y'           : svg.fmt(y)
      }),
      svg.el('g', { transform: `translate(${svg.xy(corner)}) scale(${svg.fixed(across / ARROW, 4)})` }, [
        pointing(flight.north)
      ])
    ])
  }

  /**
   * The points across each half swath on every row lit, one at each edge and
   * one on each column between, the rows lit alike gathered under their glow.
   */
  #points({ ground, rows }: Swept): string[] {
    const { columns, point } = this.gridding
    const shares             = range(columns + 1).map(column => column / columns)
    return groups(rows, ({ glow: { ink, size } }) => `${ink} ${size}`).map(([, lit]) => {
      const { ink, size } = lit[0]!.glow
      const points        = lit.flatMap(({ at }) => ground.across(at))
        .flatMap(([inner, outer]) => shares.map(across => `M${svg.xy(between(inner, outer, across))}h0`))
      return svg.el('path', {
        'class'        : 'tm-cycle-points',
        'd'            : points.join(''),
        'stroke-width' : svg.fixed(point * size, 3),
        ...ink < 1 ? { opacity: svg.fixed(ink, 3) } : {}
      })
    })
  }

  /**
   * The stretch of `flight`'s track whose points stand lit at the moment the
   * lighting reads. The sweep lights a stretch as long as the track's run
   * across the part of the plate a drawing shows, its front running from where
   * the pass enters that part as its lines set off to wholly past where it
   * leaves as its last ring lands. Each row on a whole step of the gap between
   * the columns takes its glow by how far behind the front it stands, and the
   * stretch runs back to the back-most row lit at the least or more, or to the
   * sweep's back where that row is its first, or nothing where no row stands
   * lit.
   */
  #swept(flight: Flight, { cycle, layout, network, spec }: Lighting): Swept | undefined {
    const { columns, least } = this.gridding
    const { lead, spread }   = spec.fan
    const ground             = Ground.of(flight, network.plate)
    const [enter, leave]     = ground.shown(layout.shown)
    const length             = leave - enter
    const front              = enter + 2 * length * (cycle.flown(flight, spread) + lead) / (lead + spread)
    const [back, to]         = [Math.max(enter, front - length), Math.min(leave, front)]
    const steps              = back < to ? ground.steps(back, to, ground.width / columns) : []
    const rows               = steps.map(at => ({ at, glow: this.glow((front - at) / length) }))
      .filter(({ glow }) => glow.ink >= least)
    const [first] = rows
    return first ? { from: first.at === steps[0] ? back : first.at, ground, rows, to } : undefined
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
