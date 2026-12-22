/**
 * The globe slide 6 opens on: the Earth turned to Maine, SWOT's tracks wound
 * round it one day at a time until the 21-day mesh closes.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { RADIANS, fx } from './motion.ts'
import { type Projector, coastline, facing, graticule, toView } from './sphere.ts'
import { INCLINATION } from './studies.ts'

/**
 * The globe's center and radius on the stage, and the longitude and latitude
 * it is turned to.
 */
const GLOBE = { cx: 860, cy: 498, lat: 32, lon: -69, r: 288 } as const
/**
 * How much larger the globe stands about Maine once its mesh has closed, and
 * once it has fallen all the way to the map.
 */
const GROWTH = { closed: 0.127, fallen: 34 } as const
/**
 * Maine, where the globe closes in.
 */
const MAINE = [-68.9, 44.4] as const
/**
 * Revolutions in a cycle, and the days they take.
 */
const CYCLE = { days: 21, revolutions: 292 } as const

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
const MAINE_AT = stage(MAINE[0], MAINE[1]).slice(0, 2) as [number, number]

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
 * The globe on `parent`, and its painter, which draws the mesh at day `day` of
 * the cycle, each day's tracks fading in over their own day.
 */
export function globe(sc: Scene, parent: Element) {
  const group = sc.g({}, parent)
  const body = sc.g({}, group)
  sc.el('circle', { class: 'tk-dt-disc', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r }, body)
  const clip = sc.id('globe')
  sc.el('circle', { cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r }, sc.el('clipPath', { id: clip }, sc.defs))
  sc.el('path', { class: 'tk-land tk-dt-land', 'clip-path': `url(#${clip})`, d: coastline(stage) }, body)
  sc.el('path', { class: 'tk-dt-grat', d: graticule(stage) }, body)
  const each = days()
  const total = ['']
  for (const path of each) total.push(total.at(-1)! + path)
  const done = sc.el('path', { class: 'tk-dt-mesh' }, body)
  const fresh = sc.el('path', { class: 'tk-dt-mesh' }, body)
  const [mx, my] = MAINE_AT
  const ring = sc.el('circle', { class: 'tk-dt-ring', cx: fx(mx), cy: fx(my), opacity: 0, r: 16 }, group)
  let shown = -1
  return {
    body,
    ring,
    paint(day: number): void {
      const k = Math.min(CYCLE.days, Math.floor(day))
      if (k !== shown) {
        shown = k
        done.setAttribute('d', total[k]!)
        fresh.setAttribute('d', k < CYCLE.days ? each[k]! : '')
      }
      fresh.setAttribute('opacity', fx(k < CYCLE.days ? clamp(day - k) : 0))
    },
    /**
     * The globe grown `closing` of the way to its size under the closed mesh,
     * and fallen `share` of the way to the map's Maine at (`x`, `y`): it grows
     * about Maine's own point as that point moves to the map's, and the ring's
     * stroke widens with it.
     */
    fall(closing: number, share: number, x: number, y: number): void {
      const dive = GROWTH.fallen ** share
      const scale = (1 + GROWTH.closed * closing) * dive
      group.setAttribute(
        'transform',
        `translate(${fx(lerp(mx, x, share))} ${fx(lerp(my, y, share))}) scale(${scale.toFixed(3)}) translate(${-mx} ${-my})`
      )
      ring.style.strokeWidth = `${fx(3 * Math.sqrt(dive))}px`
    }
  }
}
