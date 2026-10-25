/**
 * The transition after slide 5, Dive Down the Pass: the view dives down the
 * track of the pass slide 6 reads into its gauge, until the radius slide 6
 * draws spans that slide's map, slide 6 taking the same dive in from its
 * middle, and slide 5 showing nothing it did not show as the dive began.
 */
import * as svg                                  from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { cubicInOut }                            from '../../../../.vitepress/lib/shared/drawing/timing.ts'
import { PASS }                                  from '../../../../.vitepress/lib/shared/heights/pass.ts'
import { BY_STATION, GAUGES }                    from '../../stage/gauges.ts'
import { across, down, opacityOf }               from '../../stage/svg.ts'
import * as geometry                             from '../../transition/geometry.ts'
import { type Mask, type Reading, maskOf, take } from '../../transition/take.ts'
import type { Moment }                           from '../../transition/transition.ts'
import { kilometerAt }                           from '../slides/swaths.ts'
import { DIVE }                                  from '../talk/sounds.ts'

/**
 * What the transition reads of both slides and draws in the veil: where the
 * dive sets off, where slide 5's gauge stands, where slide 6's gauge stands and
 * how far slide 6 is zoomed against slide 5's map, and the mask slide 6 comes
 * in through, its map's disk and the whole frame.
 */
interface Parts {
  all    : SVGRectElement
  gauge  : svg.Point
  map    : SVGCircleElement
  mask   : Mask
  middle : svg.Point
  start  : svg.Point
  zoom   : number
}

/**
 * The drawing of each moment: one camera for both slides, easing in, running,
 * and settling over a long tail, so the dive arrives rather than stops, slide
 * 6 taking it from the start, held where the dive will set it down, so its map
 * grows in from the gauge exactly as the coast around it does.
 */
function diving({ all, gauge: [gx, gy], map, mask, middle: [mx, my], start: [sx, sy], zoom }: Parts): Moment {
  return (t, entering, out) => {
    const f                        = DIVE(svg.clamp((t - 0.03) / 0.95))
    const s                        = zoom ** f
    const ex                       = svg.lerp(sx, mx, f) - s * svg.lerp(sx, gx, f)
    const ey                       = svg.lerp(sy, my, f) - s * svg.lerp(sy, gy, f)
    const k                        = s / zoom
    out.style.transformOrigin      = '0 0'
    out.style.transform            = moved(ex, ey, String(s))
    out.style.opacity              = opacityOf(1 - cubicInOut((t - 0.56) / 0.32))
    entering.style.transformOrigin = '0 0'
    entering.style.transform       = moved(s * gx + ex - k * mx, s * gy + ey - k * my, k.toFixed(5))
    map.style.opacity              = opacityOf(cubicInOut((t - 0.42) / 0.28))
    all.style.opacity              = opacityOf(cubicInOut((t - 0.68) / 0.27))
    mask.on(entering)
  }
}

/**
 * A layer moved to (`x`, `y`) in the stage's units and scaled by `scale`, as
 * the transform it takes.
 */
const moved = (x: number, y: number, scale: string): string =>
  `translate(${across(x)}, ${down(y)}) scale(${scale})`

/**
 * Reads both slides and draws the veil's parts: the dive sets off where the
 * pass's track enters the frame, kept 40 inside its top, and zooms until the
 * radius slide 6 draws spans that slide's map.
 */
function parted({ defs, from, incoming, outgoing, to }: Reading): Parts {
  const outline     = from.querySelector<SVGPathElement>(`.tk-swath-outline[data-pass="${PASS.number}"]`)!
  const { a, c, u } = geometry.stripOf(outline, from)
  const ends        = [-1, 1]
    .map((side): svg.Point => [c[0] + side * a * u[0], c[1] + side * a * u[1]])
    .toSorted((one, other) => one[1] - other[1])
  const [near, far] = ends as [svg.Point, svg.Point]
  const crossing    = (40 - near[1]) / (far[1] - near[1])
  const station     = BY_STATION.get(PASS.station)!
  const mark        = geometry.boxOf(from.querySelectorAll('.gauge')[GAUGES.indexOf(station)]!, outgoing)
  const span        = PASS.radius / 1000 * kilometerAt(station)
  const sea         = geometry.boxOf(to.querySelector('circle.tk-sea')!, incoming)
  const reach       = geometry.boxOf(to.querySelector('.tk-six-ring')!, incoming).w / 2
  const center      = geometry.boxOf(to.querySelector('.tk-six-gauge')!, incoming)
  const mask        = maskOf(defs)
  const map         = svg.node('circle', {
    cx      : center.cx,
    cy      : center.cy,
    fill    : '#fff',
    opacity : 0,
    r       : sea.w / 2
  }, mask.g)
  return {
    all    : mask.whole(),
    gauge  : [mark.cx, mark.cy],
    map    : map,
    mask   : mask,
    middle : [center.cx, center.cy],
    start  : near[1] < 40 ? [svg.lerp(near[0], far[0], crossing), 40] : near,
    zoom   : Math.max(1.5, reach / span)
  }
}

export const DIVE_DOWN = take({
  build    : reading => diving(parted(reading)),
  cue      : 'diveWhooshA',
  cueAt    : 0,
  duration : 2100,
  name     : 'Dive Down the Pass'
})
