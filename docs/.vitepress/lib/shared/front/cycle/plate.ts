import { type GeoProjection, type GeoStreamWrapper, geoMercator, geoPath, geoTransform } from 'd3-geo'

import { SHORE, lonLat }          from '../../gauges/coast.ts'
import { alongOf }                from '../../schedule/ring.ts'
import type * as schedule         from '../../schedule/schedule.ts'
import { of }                     from '../../drawing/paint.ts'
import * as svg                   from '../../svg.ts'
import { type Fitting, SETTLING } from './schemas.ts'

type Located = Pick<schedule.Place, 'latitude' | 'longitude'>

/**
 * The ids a drawing of the plate gives its shore, the fade at its edges, and
 * the gradient the fade is drawn from, which a page holding two drawings keeps
 * apart.
 */
export interface Named {
  edge  : string
  fade  : string
  shore : string
}

/**
 * A transform passing each ring of the coast on with every point nearer than
 * `gap` to the last one kept left out, and leaving out a ring that keeps fewer
 * than three, where `gap` is under a pixel at any width the plate is drawn.
 */
function thinning(gap: number): GeoStreamWrapper {
  let kept: svg.Point[] = []
  return geoTransform({
    lineEnd() {
      if (kept.length < 3) return
      this.stream.lineStart()
      for (const [x, y] of kept) this.stream.point(x, y)
      this.stream.lineEnd()
    },
    lineStart() {
      kept = []
    },
    point(x, y) {
      if (kept.length === 0 || svg.distance(kept.at(-1)!, [x, y]) >= gap) kept.push([x, y])
    }
  })
}

/**
 * The plate the network's cycle is drawn on, a Mercator projection fitted to
 * every place the catalog names, with the coast drawn on past the plate's
 * edges, so a drawing taller or wider than the plate still shows coast to its
 * own edges.
 */
export class Plate {
  readonly height : number
  /**
   * The coast's outline on the plate, run on past it as far as the fitting
   * reaches.
   */
  readonly shore : string
  readonly width : number

  readonly #fitted : GeoProjection
  readonly #spec   : Fitting

  constructor(places: readonly Located[], spec: Fitting = SETTLING.plate) {
    const { height, pad, reach, tall, width } = spec
    const gauges: GeoJSON.MultiPoint          = { coordinates: places.map(lonLat), type: 'MultiPoint' }
    const thin                                = thinning(spec.thin)
    this.#fitted = geoMercator()
      .fitExtent([[pad, pad], [width - pad, height - pad]], gauges)
      .clipExtent([[-reach, -tall], [width + reach, height + tall]])
    this.#spec  = spec
    this.height = height
    this.shore  = geoPath({ stream: out => this.#fitted.stream(thin.stream(out)) }).digits(1)(SHORE)!
    this.width  = width
  }

  /**
   * What reads how far along a pass's ground track, measured on the plate, the
   * point nearest a place lies, which orders the places the pass reaches.
   */
  along(pass: schedule.Pass): (place: Located) => number {
    const track = pass.track.map(point => this.#fitted([...point])! as svg.Point)
    return place => alongOf(this.at(place), track)
  }

  /**
   * Where a place stands on the plate.
   */
  at(place: Located): svg.Point {
    return this.#fitted(lonLat(place))! as svg.Point
  }

  /**
   * The land tinted in the shore's sand, fading toward the edges of the part
   * of the plate the drawing shows, under the shore drawn as one pen line.
   */
  coast(names: Named): string {
    const shore = `#${names.shore}`
    return [
      svg.el('g', { mask: `url(#${names.fade})` }, [svg.el('use', { class: of('land-wash'), href: shore })]),
      svg.el('use', { class: of('coast'), href: shore })
    ].join('')
  }

  /**
   * What a drawing of the plate defines, meaning the shore traced once and the
   * fade the land's tint takes toward the edges of the part of the plate the
   * drawing shows, from `top` down `height`.
   */
  defined(names: Named, { height, top }: { height: number, top: number }): string {
    const { reach, tall } = this.#spec
    const wide            = {
      height : this.height + 2 * tall,
      width  : this.width + 2 * reach,
      x      : -reach,
      y      : -tall
    }
    return [
      svg.el('path', { d: this.shore, id: names.shore }),
      svg.el('radialGradient', { id: names.edge }, [
        svg.el('stop', { 'offset': '58%', 'stop-color': '#fff' }),
        svg.el('stop', { 'offset': '100%', 'stop-color': '#000' })
      ]),
      svg.el('mask', { ...wide, id: names.fade, maskUnits: 'userSpaceOnUse' }, [
        svg.el('rect', { fill: `url(#${names.edge})`, height: height, width: this.width, y: top })
      ])
    ].join('')
  }
}
