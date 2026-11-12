import * as svg from '@tidemark/kit/drawing'
import {
  type GeoPermissibleObjects,
  type GeoProjection,
  type GeoStreamWrapper,
  geoMercator,
  geoPath,
  geoTransform
} from 'd3-geo'

import { COASTLINE, SHORE, lonLat } from '../../gauges/map/coast.ts'
import { alongOf }                  from '../../schedule/passes.ts'
import type * as schedule           from '../../schedule/schedule.ts'
import { of }                       from '../../drawing/paint.ts'
import { type Fitting, SETTLING }   from './schemas.ts'

type Located = Pick<schedule.Place, 'latitude' | 'longitude'>

/**
 * The ids a drawing of the plate gives its shore, the fade at its edges, the
 * gradient the fade is drawn from, and the box the shore's pen line is kept
 * inside, which a page holding two drawings keeps apart, beside the prefix of the
 * ids of the terrain's levels where the drawing holds the levels itself.
 */
export interface Named {
  clip     : string
  edge     : string
  fade     : string
  shore    : string
  terrain? : string
}

/**
 * The part of the plate a drawing shows, from `top` down `height` in the
 * plate's units.
 */
export interface Shown {
  height : number
  top    : number
}

/**
 * The box the shore's pen line is kept inside on the plate `fitted` projects
 * onto, the corners of the box the coastline is cut to, held inside the
 * fitting's reach and drawn in by `gap` on every side, so the edges the
 * coastline is cut along fall outside it. d3-geo draws the box's north edge as
 * a great-circle arc, which a Mercator plate bows north of the corners, so the
 * box is read off its corners rather than off the outline's own bounds, which
 * reach the top of that arc.
 */
function inset(fitted: GeoProjection, gap: number): svg.Box {
  const points               = COASTLINE.flat()
  const lons                 = points.map(([lon]) => lon)
  const lats                 = points.map(([, lat]) => lat)
  const [[x0, y0], [x1, y1]] = fitted.clipExtent()!
  const [west, north]        = fitted([Math.min(...lons), Math.max(...lats)])!
  const [east, south]        = fitted([Math.max(...lons), Math.min(...lats)])!
  const [left, top]          = [Math.max(west, x0) + gap, Math.max(north, y0) + gap]
  return [left, top, Math.min(east, x1) - gap - left, Math.min(south, y1) - gap - top]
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
 * The ids a drawing holding the terrain's levels itself gives its plate, each
 * under `prefix`.
 */
export const namedUnder = (prefix: string): Required<Named> => ({
  clip    : `${prefix}-clip`,
  edge    : `${prefix}-edge`,
  fade    : `${prefix}-fade`,
  shore   : `${prefix}-shore`,
  terrain : `${prefix}-level-`
})

/**
 * The plate the network's cycle is drawn on, a Mercator projection fitted to
 * every place the catalog names, with the coast drawn on past the plate's edges
 * as far as the coastline reaches. A drawing taller or wider than the plate
 * shows coast toward its own edges, and the shore's pen line stops short of the
 * box the coastline is cut to, so that box's edges draw no line where a drawing
 * reaches past them.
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
  readonly #kept   : svg.Box
  readonly #spec   : Fitting

  constructor(places: readonly Located[], spec: Fitting = SETTLING.plate) {
    const { height, pad, reach, tall, width } = spec
    const gauges: GeoJSON.MultiPoint          = { coordinates: places.map(lonLat), type: 'MultiPoint' }
    this.#fitted = geoMercator()
      .fitExtent([[pad, pad], [width - pad, height - pad]], gauges)
      .clipExtent([[-reach, -tall], [width + reach, height + tall]])
    this.#kept  = inset(this.#fitted, spec.thin)
    this.#spec  = spec
    this.height = height
    this.shore  = this.traced(SHORE, spec.thin)
    this.width  = width
  }

  /**
   * The box of everything the plate draws, past its own edges as far as the
   * fitting reaches.
   */
  get extent(): svg.Attributes {
    const { reach, tall } = this.#spec
    return { height: this.height + 2 * tall, width: this.width + 2 * reach, x: -reach, y: -tall }
  }

  /**
   * What reads how far along a pass's ground track, measured on the plate, the
   * point nearest a place lies, which orders the places the pass reaches.
   */
  along(pass: schedule.Pass): (place: Located) => number {
    const track = pass.track.map(point => this.project(point))
    return place => alongOf(this.at(place), track)
  }

  /**
   * Where a place stands on the plate.
   */
  at(place: Located): svg.Point {
    return this.project(lonLat(place))
  }

  /**
   * Where a place stands on the plate, each coordinate rounded to a tenth as a
   * drawing is written.
   */
  written(place: Located): [cx: string, cy: string] {
    const [cx, cy] = this.at(place)
    return [svg.fmt(cx), svg.fmt(cy)]
  }

  /**
   * The land tinted in the shore's sand, fading toward the edges of the part
   * of the plate the drawing shows, under the shore drawn as one pen line kept
   * inside the box the coastline is cut to.
   */
  coast(names: Named): string {
    const shore = `#${names.shore}`
    return [
      svg.el('g', { mask: `url(#${names.fade})` }, [svg.el('use', { class: of('land-wash'), href: shore })]),
      svg.el('use', { 'class': of('coast'), 'clip-path': `url(#${names.clip})`, 'href': shore })
    ].join('')
  }

  /**
   * What a drawing of the plate defines, meaning the shore traced once, the
   * fade the land's tint takes toward the edges of the part of the plate the
   * drawing shows, from `top` down `height`, and the box the shore's pen line
   * is kept inside.
   */
  defined(names: Named, shown: Shown): string {
    const [left, high, across, down] = this.#kept
    return [
      svg.el('path', { d: this.shore, id: names.shore }),
      svg.el('radialGradient', { id: names.edge }, [
        svg.el('stop', { 'offset': '58%', 'stop-color': '#fff' }),
        svg.el('stop', { 'offset': '100%', 'stop-color': '#000' })
      ]),
      svg.el('mask', { ...this.extent, id: names.fade, maskUnits: 'userSpaceOnUse' }, [
        svg.el('rect', { fill: `url(#${names.edge})`, ...this.part(shown) })
      ]),
      svg.el('clipPath', { id: names.clip }, [
        svg.el('rect', { height: svg.fmt(down), width: svg.fmt(across), x: svg.fmt(left), y: svg.fmt(high) })
      ])
    ].join('')
  }

  /**
   * The box of `shown`, the part of the plate a drawing shows.
   */
  part({ height, top }: Shown): svg.Attributes {
    return { height, width: this.width, y: top }
  }

  /**
   * Traces `shape` onto the plate to tenths of its units, leaving out each
   * point nearer than `gap` to the last one kept.
   */
  traced(shape: GeoPermissibleObjects, gap: number): string {
    const thin = thinning(gap)
    return geoPath({ stream: out => this.#fitted.stream(thin.stream(out)) }).digits(1)(shape)!
  }

  /**
   * Where a longitude and latitude pair stands on the plate.
   */
  project(point: svg.Point): svg.Point {
    return this.#fitted([...point])! as svg.Point
  }
}
