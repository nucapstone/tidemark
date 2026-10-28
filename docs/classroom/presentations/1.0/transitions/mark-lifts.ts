/**
 * The transition after slide 2, One Mark Lifts: Bar Harbor's mark rises off
 * slide 2 as the frame rises with it, and settles into slide 3's gauge as its
 * sensor, the gauge's arm and piling drawing out from it and staying on the
 * slide.
 */
import { mean } from 'd3-array'

import * as svg                     from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { cubicInOut }               from '../../../../.vitepress/lib/shared/drawing/timing.ts'
import { H }                        from '../../stage/schemas.ts'
import { down, opacityOf, pointed } from '../../stage/svg.ts'
import * as geometry                from '../../transition/geometry.ts'
import { blend, colorOf }           from '../../transition/look.ts'
import { type Reading, away, take } from '../../transition/take.ts'
import type { Moment }              from '../../transition/transition.ts'
import { readerMark }               from '../slides/survey.ts'

/**
 * What the transition reads of both slides and draws in the veil: the mark
 * and its disc, the sensor's outline as 48 points round its middle, each as
 * its offset from the middle beside that offset's direction, so the disc can
 * take the same 48 points at the same angles and turn into the outline point
 * for point, and the gauge's arm and piling, each where slide 3 draws it.
 */
interface Parts {
  arm     : SVGRectElement
  bar     : SVGRectElement
  corners : DOMPoint[]
  mark    : SVGGElement
  middle  : svg.Point
  piling  : SVGLineElement
  post    : SVGLineElement
  rays    : svg.Point[]
  sensor  : SVGPathElement
  shape   : SVGPolygonElement
  start   : svg.Point & { r: number }
  turns   : svg.Point[]
}

/**
 * The drawing of each moment: the frame panning up, the mark rising with
 * slide 2 and set down with slide 3 as it turns into the sensor, and the arm
 * and piling drawing out from it, carried with it wherever it is.
 */
function lifting(parts: Parts): Moment {
  const { arm, bar, corners, mark, middle: [sx, sy], piling, post, rays, sensor, shape, start, turns } = parts
  const glyph                = mark.querySelector('.tk-glyph-body')!
  const look                 = getComputedStyle(glyph)
  const fill                 = blend(look.fill, getComputedStyle(sensor).fill)
  const [stroke, washed]     = [geometry.widthOf(glyph), Number(look.fillOpacity)]
  const [ax, ay, aw, ah, ar] = geometry.lengthsOf(arm.x, arm.y, arm.width, arm.height, arm.rx)
  const [px, top, foot]      = geometry.lengthsOf(piling.x1, piling.y1, piling.y2)
  return (t, incoming, out) => {
    const pan                = cubicInOut((t - 0.06) / 0.84) * H
    out.style.transform      = `translateY(${down(pan)})`
    incoming.style.transform = `translateY(${down(pan - H)})`
    away(mark)
    away(sensor)
    away(arm)
    away(piling)
    const f    = cubicInOut((t - 0.02) / 0.8)
    const x    = svg.lerp(start[0], sx, f)
    const y    = svg.lerp(start[1] + pan, sy + pan - H, f)
    const form = cubicInOut((t - 0.42) / 0.36)
    const r    = start.r * (1 + 0.3 * Math.sin(Math.PI * svg.clamp(t / 0.6)))
    for (let k = 0; k < corners.length; k++) {
      corners[k]!.x = x + svg.lerp(r * turns[k]![0], rays[k]![0], form)
      corners[k]!.y = y + svg.lerp(r * turns[k]![1], rays[k]![1], form)
    }
    shape.style.fill         = fill(form)
    shape.style.fillOpacity  = opacityOf(svg.lerp(washed, 1, form))
    shape.style.strokeWidth  = `${(stroke * (1 - form)).toFixed(2)}px`
    const tall               = ah * cubicInOut((t - 0.5) / 0.12)
    bar.x.baseVal.value      = ax + x - sx
    bar.y.baseVal.value      = ay + ah - tall + y - sy
    bar.width.baseVal.value  = svg.lerp(2 * (sx - ax), aw, cubicInOut((t - 0.52) / 0.26))
    bar.height.baseVal.value = tall
    bar.rx.baseVal.value     = Math.min(ar, tall / 2)
    const run                = cubicInOut((t - 0.62) / 0.3)
    post.x1.baseVal.value    = post.x2.baseVal.value = px + x - sx
    post.y1.baseVal.value    = top + y - sy
    post.y2.baseVal.value    = svg.lerp(top, foot, run) + y - sy
    post.style.opacity       = opacityOf(run * (foot - top) / 6)
  }
}

/**
 * Reads both slides and draws the veil's parts, the piling under the arm and
 * the sensor over both, in the slide's own order.
 */
function parted({ from, layer, to }: Reading): Parts {
  const mark              = readerMark(from, 'NWLON_8413320')
  const body              = mark.querySelector<SVGCircleElement>('.tk-glyph-body')!
  const sensor            = to.querySelector<SVGPathElement>('.tk-sensor')!
  const outline           = geometry.around(geometry.cornersIn(sensor.getAttribute('d')!), 48)
  const middle: svg.Point = [mean(outline, ([x]) => x)!, mean(outline, ([, y]) => y)!]
  const rays              = outline.map(([x, y]): svg.Point => [x - middle[0], y - middle[1]])
  const arm               = to.querySelector<SVGRectElement>('.tk-arm')!
  const piling            = to.querySelector<SVGLineElement>('.tk-piling')!
  const post              = svg.node('line', {
    'stroke'         : colorOf(piling, 'stroke'),
    'stroke-linecap' : 'round',
    'stroke-width'   : geometry.widthOf(piling)
  }, layer)
  const bar     = svg.node('rect', { fill: colorOf(arm, 'fill') }, layer)
  const shape   = svg.node('polygon', { 'stroke': colorOf(body, 'fill'), 'stroke-linejoin': 'round' }, layer)
  const corners = pointed(shape, rays.length)
  const start   = Object.assign(geometry.centerOf(mark, from), { r: body.r.baseVal.value })
  const turns   = rays.map(([x, y]): svg.Point => [Math.cos(Math.atan2(y, x)), Math.sin(Math.atan2(y, x))])
  return { arm, bar, corners, mark, middle, piling, post, rays, sensor, shape, start, turns }
}

export const MARK_LIFTS = take({
  build    : reading => lifting(parted(reading)),
  cue      : 'liftGlideA',
  cueAt    : 0,
  duration : 2000,
  name     : 'One Mark Lifts'
})
