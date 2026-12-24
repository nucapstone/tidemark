/**
 * Slide 1's chart: Maine's coast on the sea's open page, a fringe of tide along
 * it, the graticule, the gauges, and pass 313 flying down over Rockland. The
 * chart is drawn from the milliseconds its slide has reached, so a moment
 * sought draws as a moment played.
 */
import type { Scene } from '../../beats/scene.ts'
import { opacityOf } from '../../stage/svg.ts'
import { marks } from './opening-gauges.ts'
import { type Fade, pictured } from './opening-ground.ts'
import * as map from './opening-map.ts'
import { glide, since } from './opening-motion.ts'
import { pass } from './opening-pass.ts'
import { SAID } from './opening-said.ts'
import { bounds, coast } from './opening-shore.ts'

/**
 * The meridians and parallels in the blue, and their degrees, fading in with
 * the coast.
 */
function graticule(sc: Scene, clip: string, fade: string, span: Fade): (ms: number) => void {
  const net = sc.g()
  const lines = sc.g({ class: 'tk-op-graticule', mask: fade }, sc.g({ 'clip-path': clip }, net))
  const paths: string[] = []
  const ruled = (d: string): SVGPathElement => {
    paths.push(d)
    return sc.el('path', { d }, lines)
  }
  const degrees: SVGTextElement[] = []
  for (const longitude of [-70, -69, -68, -67]) {
    const [x] = map.at(longitude, 44)
    if (x < 40 || x > 1560) continue
    ruled(`M${x.toFixed(1)} 36V${map.AREA.foot}`)
    if (x < 1083) degrees.push(sc.text(x + 10, 852, `${-longitude}°W`, 'tk-label tk-halo tk-op-degree'))
  }
  const parallels = [44, 44.5].map(latitude => {
    const [, y] = map.at(-69, latitude)
    if (latitude === 44) degrees.push(sc.text(1552, y - 38, '44°N', 'tk-label tk-halo tk-op-degree tk-end'))
    return ruled(`M36 ${y.toFixed(1)}H1564`)
  })
  pictured(sc, net, 'graticule', [[{ like: parallels[0]!, paths }]], span)
  return ms => {
    const tidemark = SAID.tidemark * 1000
    net.setAttribute('opacity', opacityOf(glide(since(ms, tidemark + 300, 900))))
    degrees.forEach((label, index) => {
      label.style.opacity = opacityOf(0.45 * glide(since(ms, tidemark + 360 + index * 60, 900)))
    })
  }
}

/**
 * The chart under the banner, as a painter of it at `ms` milliseconds into the
 * slide.
 */
export function chart(sc: Scene): (ms: number) => void {
  const { clip, fade, span } = bounds(sc)
  const wiped = coast(sc, clip, fade, span)
  const ruled = graticule(sc, clip, fade, span)
  const gauged = marks(sc, clip)
  const flown = pass(sc, clip, gauged.targets)
  return ms => {
    wiped(ms)
    ruled(ms)
    gauged.paint(ms)
    flown(ms)
  }
}
