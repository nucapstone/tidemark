/**
 * The camera tracks the coast from slide 6 to Bar Harbor, where slide 7 opens.
 */
import { type Point, distance } from '@tidemark/kit/drawing'
import { greatestIndex } from 'd3-array'

import { ACTIVE } from '../../stage/gauges.ts'
import * as schemas from '../../stage/schemas.ts'
import * as svg from '../../stage/svg.ts'
import type { Reading } from '../../transition/take.ts'
import { fx } from '../slides/motion.ts'
import { LENS, onLens } from '../slides/residual-lens.ts'
import * as frame from './frame.ts'
import * as trailCamera from './trail-camera.ts'
import * as marks from './trail-marks.ts'

/**
 * How long the take runs, after which slide 7 stands on its own ground.
 */
const END = 2200
/**
 * How many milliseconds, one frame, the camera runs behind the take, as it
 * does in the talk's video.
 */
const LATE = 1000 / 60

/**
 * How many times its size on slide 6 slide 7 draws the coast, read between the
 * gauge at `bay` and the one of `sites` farthest from it.
 */
function closeness(bay: Point, sites: readonly Point[]): number {
  const far = greatestIndex(sites, site => distance(site, bay))!
  return distance([LENS.cx, LENS.cy], onLens(ACTIVE[far]!)) / distance(bay, sites[far]!)
}

/**
 * The slide draws gauges in catalog order. The camera runs up the coast they
 * line to the Bar Harbor anchor, ringing one at each note, while the slide's
 * head stays where it stands and fades. Slide 7 lies over slide 6 with its
 * ground clear, its map following the same camera down to its own place as it
 * opens round the point the camera follows.
 */
export function trail(reading: Reading): frame.Moment {
  const { from, layer, outgoing } = reading
  const sites = [...from.querySelectorAll('.tk-dt-dot')].slice(0, ACTIVE.length).map(el => {
    const { cx, cy, w } = frame.bounds(el, outgoing)
    return { color: getComputedStyle(el).fill, cx, cy, w }
  })
  const places = sites.map(({ cx, cy }): Point => [cx, cy])
  const bay = places[ACTIVE.findIndex(gauge => gauge.station === 'NWLON_8413320')]!
  const full = closeness(bay, places)
  const path = trailCamera.camera(bay, full, places)
  const head = marks.headings(reading)
  const ring = marks.rings(layer, path, sites)
  return (ms, next, last) => {
    const u = trailCamera.way(ms - LATE)
    const zoom = path.zoomAt(u)
    const [vx, vy] = path.view(u)
    const [dx, dy] = [schemas.W / 2 - zoom * vx, schemas.H / 2 - zoom * vy]
    const screen = (x: number, y: number): Point => [dx + zoom * x, dy + zoom * y]
    const lands = ms >= END
    const size = zoom / full
    const [bx, by] = screen(...bay)
    next
      .querySelector('[data-map]')
      ?.setAttribute(
        'transform',
        lands ? '' : `translate(${fx(bx)} ${fx(by)}) scale(${size.toFixed(4)}) translate(${-LENS.cx} ${-LENS.cy})`
      )
    next.style.background = lands ? '' : 'transparent'
    last.style.transformOrigin = '0 0'
    last.style.transform = `translate(${svg.across(dx)}, ${svg.down(dy)}) scale(${zoom})`
    last.style.opacity = svg.opacityOf(1 - marks.smooth((ms - 1000) / 1100))
    const opened = marks.smooth((ms - 700) / 1200)
    const corner: Point = [bx - size * LENS.cx, by - size * LENS.cy]
    marks.open(next, screen(...path.follow(u)), corner, full, opened, size)
    next.style.opacity = svg.opacityOf(opened > 0 ? marks.smooth((ms - 450) / 600) : 0)
    head(ms)
    ring(ms, screen, zoom)
  }
}
