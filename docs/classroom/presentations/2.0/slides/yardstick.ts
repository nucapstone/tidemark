/**
 * Slide 8, a small, steady offset: one gauge's passes show how a gauge set too
 * high and a satellite reading high look alike, and fall onto Maine's coast
 * where the five anchors stand. Each anchor's passes fly into one swarm, which
 * parts into a strip for each, with the 5 cm band round the median of their
 * medians, and the reading slides by that median onto the agency's zero.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { quadOut, sprung } from './eased.ts'
import { fx } from './motion.ts'
import { EASE, clock, run } from './timeline.ts'
import { bridge } from './yardstick-bridge.ts'
import { chart } from './yardstick-chart.ts'
import { coast } from './yardstick-coast.ts'
import { OFFSET, type View } from './yardstick-data.ts'
import { clipOf, dots } from './yardstick-dots.ts'
import { RECORDING, SAID, slideAt } from './yardstick-said.ts'

/**
 * The claim under the chart each beat makes, with the second it comes in and
 * the second it leaves.
 */
const CLAIMS = [
  [`SWOT reads ${OFFSET.toFixed(1)} cm above the gauge at the median.`, SAID.medianClaim, SAID.within - 0.3],
  ['All five within 5 cm, each from over a hundred passes.', SAID.within + 0.9, SAID.those - 0.3],
  [`Those ${OFFSET.toFixed(1)} cm come off every other gauge’s reading.`, SAID.every, Infinity]
] as const

/**
 * Slide 8 in its four beats: the anchors, the median, the band, and the
 * yardstick.
 */
export const YARDSTICK: Slide = {
  beats: ['The anchors', 'The median', 'The band', 'The yardstick'],
  cls: 'tk-yardstick',
  name: 'A small, steady offset',

  draw(sc) {
    const read = clock(RECORDING)
    const out = SAID.anchors - 1.3
    const shore = coast(sc, out)
    heading(sc, 'RESULT 1', 'A small, steady offset')
    const first = bridge(sc, sc.svg, out, shore.at)
    const world = sc.g()
    const under = sc.g({}, world)
    const layers = { over: sc.g({}, world), under }
    const axis = chart(sc, sc.svg, layers)
    const swarm = dots(sc, layers.under, shore.origins)
    // The chart's zero is drawn on the stage after the world, and the median line has to cross over it.
    sc.svg.append(world)
    const clip = clipOf(sc)
    const lines = CLAIMS.map(([words]) => sc.text(80, 838, words, 'tk-lede tk-is-ink', { opacity: 0 }))
    sc.tick(s => {
      const now = read(s)
      const view: View = {
        part: sprung(now, SAID.within - 0.5, 0.18, 1.3),
        sh: OFFSET * sprung(slideAt(now), SAID.those, 0.2, 1.4),
        z: run(now, SAID.each + 0.45, 1.6, EASE.line)
      }
      shore.paint(now)
      first.paint(now)
      axis.paint(now, view)
      swarm.paint(now, view)
      world.setAttribute('clip-path', now >= SAID.each + 0.45 ? clip : 'none')
      lines.forEach((line, k) => {
        const [, from, until] = CLAIMS[k]!
        const p = sprung(now, from, 0.15, 0.7)
        line.setAttribute('transform', `translate(0 ${fx(10 * (1 - p))})`)
        line.setAttribute('opacity', (Math.min(1, p) * (1 - run(now, until, 0.35, quadOut))).toFixed(2))
      })
    })
  }
}
