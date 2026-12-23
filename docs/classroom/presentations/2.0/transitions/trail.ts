/**
 * The camera tracks the coast from slide 6 to Bar Harbor, where slide 7 opens.
 */
import type { Point } from '@tidemark/kit/drawing'

import { ACTIVE } from '../../stage/gauges.ts'
import * as schemas from '../../stage/schemas.ts'
import * as svg from '../../stage/svg.ts'
import type { Reading } from '../../transition/take.ts'
import { LENS } from '../slides/residual-lens.ts'
import * as frame from './frame.ts'
import * as trailCamera from './trail-camera.ts'
import * as marks from './trail-marks.ts'

/**
 * How long the take runs, after which slide 7 stands on its own ground.
 */
const END = 2200
/**
 * How many milliseconds, one frame, the picture runs behind the take, as it
 * does in the talk's video.
 */
const LATE = 1000 / 60

/**
 * The slide draws gauges in catalog order. The camera runs up the coast they
 * line to the Bar Harbor anchor, ringing one at each note, while the slide's
 * head stays where it stands and fades. Slide 7 lies over slide 6 with its
 * ground clear, its whole layer following the same camera down to its own
 * place as it opens round the point the camera follows.
 */
export function trail(reading: Reading): frame.Moment {
  const { from, layer, outgoing } = reading
  const sites = [...from.querySelectorAll('.tk-dt-dot')].slice(0, ACTIVE.length).map(el => {
    const { cx, cy, w } = frame.bounds(el, outgoing)
    return { color: getComputedStyle(el).fill, cx, cy, w }
  })
  const places = sites.map(({ cx, cy }): Point => [cx, cy])
  const bay = places[ACTIVE.findIndex(gauge => gauge.station === 'NWLON_8413320')]!
  const full = trailCamera.closeness(bay, places)
  const path = trailCamera.camera(bay, full, places)
  const head = marks.headings(reading)
  const ring = marks.rings(layer, path, sites)
  const wash = marks.washes()
  return (ms, next, last) => {
    const at = ms - LATE
    const u = trailCamera.way(at)
    const zoom = path.zoomAt(u)
    const [vx, vy] = path.view(u)
    const [dx, dy] = [schemas.W / 2 - zoom * vx, schemas.H / 2 - zoom * vy]
    const screen = (x: number, y: number): Point => [dx + zoom * x, dy + zoom * y]
    const lands = ms >= END
    const size = zoom / full
    const [bx, by] = screen(...bay)
    const opened = marks.smooth((at - 700) / 1200)
    const corner: Point = [bx - size * LENS.cx, by - size * LENS.cy]
    next.style.background = lands ? '' : 'transparent'
    // Chrome keeps a `will-change` layer's first raster and stretches it, the soft coast of the video
    next.style.willChange = lands ? '' : 'transform, opacity'
    next.style.transformOrigin = lands ? '' : '0 0'
    // The layer is unseen until its circle opens, so its first raster is at full size
    next.style.transform =
      lands || opened === 0
        ? ''
        : `translate(${svg.across(corner[0])}, ${svg.down(corner[1])}) scale(${size.toFixed(5)})`
    last.style.willChange = 'transform'
    last.style.transformOrigin = '0 0'
    last.style.transform = `translate(${svg.across(dx)}, ${svg.down(dy)}) scale(${zoom})`
    wash(1 - marks.smooth((at - 1000) / 1100), last)
    marks.open(next, screen(...path.follow(u)), corner, full, opened, size)
    next.style.opacity = svg.opacityOf(opened > 0 ? marks.smooth((at - 450) / 600) : 0)
    head(at)
    ring(at, screen, zoom)
  }
}
