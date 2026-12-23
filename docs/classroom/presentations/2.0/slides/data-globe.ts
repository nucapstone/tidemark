/**
 * The globe slide 6 opens on: the Earth turned to Maine, SWOT's tracks wound
 * round it one day at a time until the 21-day mesh closes, and its fall onto
 * the map.
 */
import { type Point, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import type * as site from '../../stage/site.ts'
import * as drop from './data-fall.ts'
import { coastOf } from './data-veil.ts'
import { RADIANS, fx } from './motion.ts'
import { type Projector, coastline, facing, toView } from './sphere.ts'
import { INCLINATION } from './studies.ts'

/**
 * The globe's center and radius on the stage, and the longitude and latitude
 * it is turned to.
 */
const GLOBE = { cx: 860, cy: 500, lat: 32, lon: -69, r: 290 } as const
/**
 * Maine, where the globe closes in.
 */
export const MAINE = { latitude: 44.4, longitude: -68.9 } as const
/**
 * Revolutions in a cycle, and the days they take.
 */
const CYCLE = { days: 21, revolutions: 292 } as const
/**
 * The degrees between the graticule's meridians and between its parallels, and
 * the latitude of the parallel nearest each pole.
 */
const GRID = { meridians: 20, parallels: 15, polar: 75 } as const
/**
 * The ring round Maine: its radius, how much larger it closes in from, its
 * stroke, and the globe's coast's stroke beside the map's.
 */
const RING = { from: 1.8, r: 16, width: 2.5 } as const
const SHORE = { globe: 0.8, map: 1.1 } as const
/**
 * The focus about Maine: its radius as a share of the globe's, and where the
 * mesh and land start to fade from whole and how much of them is left at it.
 */
const FOCUS = { left: 0.3, r: 1.1, whole: 0.27 } as const
/**
 * The light on the sea: where its gradient is centered from the globe's center
 * and how far it reaches, as shares of the radius.
 */
const LIGHT = { r: 1.5, x: -0.35, y: -0.4 } as const

/**
 * The globe's projection on the stage: a point past the limb is pressed onto
 * it, which keeps a filled outline closed.
 */
const stage: Projector = (() => {
  const look = toView(GLOBE.lon, GLOBE.lat)
  return (lon, lat) => {
    const [x, y, z] = look(lon, lat)
    if (z >= 0) return [GLOBE.cx + GLOBE.r * x, GLOBE.cy - GLOBE.r * y, z]
    const edge = Math.hypot(x, y) || 1
    return [GLOBE.cx + (GLOBE.r * x) / edge, GLOBE.cy - (GLOBE.r * y) / edge, z]
  }
})()

/**
 * Where Maine stands on the globe.
 */
const MAINE_AT = stage(MAINE.longitude, MAINE.latitude).slice(0, 2) as [number, number]

/**
 * The paths each day of the cycle adds to the mesh: that day's revolutions,
 * each shifted west of the one before.
 */
function days(): string[] {
  const shift = (360 * CYCLE.days) / CYCLE.revolutions
  const paths = Array.from({ length: CYCLE.days }, () => '')
  for (let rev = 0; rev < CYCLE.revolutions; rev++) {
    const points = []
    for (let u = 0; u <= 360; u += 4) {
      const arg = u * RADIANS
      const lat = Math.asin(Math.sin(INCLINATION) * Math.sin(arg)) / RADIANS
      const lon =
        -40 -
        rev * shift +
        Math.atan2(Math.cos(INCLINATION) * Math.sin(arg), Math.cos(arg)) / RADIANS -
        (u / 360) * shift
      points.push(stage(((lon + 540) % 360) - 180, lat))
    }
    const day = Math.min(CYCLE.days - 1, Math.floor((rev * CYCLE.days) / CYCLE.revolutions))
    paths[day] += facing(points)
  }
  return paths
}

/**
 * The mask on `sc` that fades what it covers with its distance from Maine.
 */
function focusOf(sc: Scene): string {
  const [shade, id] = [sc.id('focus-shade'), sc.id('focus')]
  const [cx, cy] = MAINE_AT
  const box = { height: 2 * GLOBE.r + 20, width: 2 * GLOBE.r + 20, x: GLOBE.cx - GLOBE.r - 10, y: GLOBE.cy - GLOBE.r - 10 }
  const fade = sc.el(
    'radialGradient',
    { cx: fx(cx), cy: fx(cy), gradientUnits: 'userSpaceOnUse', id: shade, r: fx(FOCUS.r * GLOBE.r) },
    sc.defs
  )
  sc.el('stop', { offset: FOCUS.whole, 'stop-color': '#fff' }, fade)
  sc.el('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': FOCUS.left }, fade)
  const mask = sc.el('mask', { ...box, id, maskUnits: 'userSpaceOnUse' }, sc.defs)
  sc.el('rect', { ...box, fill: `url(#${shade})` }, mask)
  return `url(#${id})`
}

/**
 * The graticule, its meridians run from pole to pole.
 */
function graticule(): string {
  let d = ''
  for (let lon = -180; lon < 180; lon += GRID.meridians)
    d += facing(Array.from({ length: 46 }, (_, k) => stage(lon, -90 + 4 * k)))
  for (let lat = -GRID.polar; lat <= GRID.polar; lat += GRID.parallels)
    d += facing(Array.from({ length: 91 }, (_, k) => stage(-180 + 4 * k, lat)))
  return d
}

/**
 * The map's coast of Maine as lines of points, each also laid back onto the
 * globe: the plate's shore is unprojected, the plate being all but linear over
 * so small a span, and projected as the globe's own land is.
 */
function maineCoast(ch: site.Plated): drop.Carried[][] {
  const { latitude: lat, longitude: lon } = MAINE
  const [x0, y0] = ch.fit.at(MAINE)
  const east = ch.fit.at({ latitude: lat, longitude: lon + 1 })[0] - x0
  const north = ch.fit.at({ latitude: lat + 1, longitude: lon })[1] - y0
  const [sx, sy] = ch.P(MAINE)
  const point = (pair: string): drop.Carried => {
    const [x, y] = pair.split(',').map(Number) as [number, number]
    const [gx, gy] = stage(lon + (x - x0) / east, lat + (y - y0) / north)
    return { globe: [gx, gy], map: [sx + x - x0, sy + y - y0] }
  }
  return coastOf(ch.fit.shore)
    .split('M')
    .filter(Boolean)
    .map(line => {
      const points = line.replace('Z', '').split('L').map(point)
      return line.endsWith('Z') ? [...points, points[0]!] : points
    })
}

/**
 * The sea on `parent`: the disc, lit from its upper left.
 */
function seaOf(sc: Scene, parent: Element): void {
  const id = sc.id('sea')
  const [cx, cy] = [GLOBE.cx + LIGHT.x * GLOBE.r, GLOBE.cy + LIGHT.y * GLOBE.r]
  const light = sc.el(
    'radialGradient',
    { cx: fx(cx), cy: fx(cy), gradientUnits: 'userSpaceOnUse', id, r: fx(LIGHT.r * GLOBE.r) },
    sc.defs
  )
  sc.el('stop', { class: 'tk-dt-lit', offset: 0 }, light)
  sc.el('stop', { class: 'tk-dt-deep', offset: 1 }, light)
  sc.el('circle', { class: 'tk-dt-disc', cx: GLOBE.cx, cy: GLOBE.cy, fill: `url(#${id})`, r: GLOBE.r }, parent)
}

/**
 * How far the `points` spread about their mean.
 */
function spread(points: readonly Point[]): number {
  const mean = [0, 1].map(axis => points.reduce((sum, point) => sum + point[axis]!, 0) / points.length)
  const squares = points.reduce((sum, [x, y]) => sum + (x - mean[0]!) ** 2 + (y - mean[1]!) ** 2, 0)
  return Math.sqrt(squares / points.length)
}

/**
 * The globe's sea, land, graticule, and Maine's coast from `lines`, on
 * `parent`.
 */
function ground(sc: Scene, lines: readonly (readonly drop.Carried[])[], parent: Element) {
  seaOf(sc, parent)
  const clip = sc.id('globe')
  sc.el('circle', { cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r }, sc.el('clipPath', { id: clip }, sc.defs))
  const focus = focusOf(sc)
  const land = sc.g({ 'clip-path': `url(#${clip})` }, parent)
  sc.el('path', { class: 'tk-land tk-dt-land', d: coastline(stage), mask: focus }, land)
  const grid = sc.el('path', { class: 'tk-dt-grat', d: graticule() }, parent)
  const maine = sc.el('path', { class: 'tk-dt-maine', d: drop.traced(lines, point => point.globe) }, parent)
  return { focus, grid, land, maine }
}

/**
 * The mesh on `parent` under the `focus` mask, and its painter at day `day` of
 * the cycle, each day's tracks fading in over their own day.
 */
function meshOf(sc: Scene, focus: string, parent: Element) {
  const group = sc.g({ mask: focus }, parent)
  const each = days()
  const total = ['']
  for (const path of each) total.push(total.at(-1)! + path)
  const done = sc.el('path', { class: 'tk-dt-mesh' }, group)
  const fresh = sc.el('path', { class: 'tk-dt-mesh' }, group)
  let shown = -1
  return {
    group,
    paint(day: number): void {
      const k = Math.min(CYCLE.days, Math.floor(day))
      if (k !== shown) {
        shown = k
        done.setAttribute('d', total[k]!)
        fresh.setAttribute('d', k < CYCLE.days ? each[k]! : '')
      }
      fresh.setAttribute('opacity', fx(k < CYCLE.days ? clamp(day - k) : 0))
    }
  }
}

/**
 * The globe on `parent`, the coast of `ch`'s map brighter on it, and its
 * painter.
 */
export function globe(sc: Scene, ch: site.Plated, parent: Element) {
  const lines = maineCoast(ch)
  const flat = lines.flat()
  const end = spread(flat.map(point => point.map)) / spread(flat.map(point => point.globe))
  const group = sc.g({}, parent)
  const { focus, grid, land, maine } = ground(sc, lines, group)
  const mesh = meshOf(sc, focus, group)
  const [mx, my] = MAINE_AT
  const ring = sc.el('circle', { class: 'tk-dt-ring', cx: fx(mx), cy: fx(my), opacity: 0 }, group)
  const carried = sc.el('path', { class: 'tk-dt-carried', visibility: 'hidden' }, parent)
  return {
    /**
     * The mesh wound to `day` of the cycle and the ring `shown` of the way in,
     * the globe `p` of the way through its fall: it grows about Maine's own
     * point as that point moves to the map's at `to`, and Maine's coast is
     * carried to where `laid` puts the map's. Returns the map's opacity, whole
     * once the globe covers `panel`.
     */
    paint(
      day   : number,
      laid  : (point: Point) => Point,
      p     : number,
      panel : readonly [number, number, number, number],
      shown : number,
      to    : Point
    ): number {
      const at = drop.falling(day, end, p)
      const [tx, ty] = [lerp(mx, to[0], at.way), lerp(my, to[1], at.way)]
      const moved = ([x, y]: Point): Point => [(x - mx) * at.scale + tx, (y - my) * at.scale + ty]
      const going = p > 0 && p < 1
      mesh.paint(day)
      group.setAttribute('transform', `translate(${fx(tx)} ${fx(ty)}) scale(${at.scale.toFixed(3)}) translate(${-mx} ${-my})`)
      group.setAttribute('opacity', at.globe.toFixed(3))
      for (const part of [grid, mesh.group]) part.setAttribute('opacity', at.tracks.toFixed(3))
      land.setAttribute('opacity', at.land.toFixed(3))
      ring.setAttribute('opacity', fx(shown))
      ring.setAttribute('r', fx(RING.r * lerp(RING.from, 1, shown)))
      ring.style.strokeWidth = `${fx(RING.width * Math.sqrt(at.resting * at.scale))}px`
      maine.setAttribute('visibility', p > 0 ? 'hidden' : 'visible')
      maine.style.strokeWidth = `${(SHORE.globe * at.resting).toFixed(2)}px`
      carried.setAttribute('visibility', going ? 'visible' : 'hidden')
      if (going) {
        carried.setAttribute('d', drop.carriedPath(lines, moved, laid, at.carried))
        carried.style.setProperty('--dt-carried', `${fx(100 * at.carried)}%`)
        carried.style.strokeWidth = `${lerp(SHORE.globe * at.resting, SHORE.map, at.carried).toFixed(2)}px`
      }
      if (p >= 1) return 1
      const [x, y] = moved([GLOBE.cx, GLOBE.cy])
      const [left, top, width, height] = panel
      const covered = [left, left + width].every(cx =>
        [top, top + height].every(cy => Math.hypot(cx - x, cy - y) < GLOBE.r * at.scale)
      )
      return p > 0 && covered ? 1 : at.map
    }
  }
}
