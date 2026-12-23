/**
 * Slide 8, a small, steady offset: one gauge's passes show how a gauge set too
 * high and a satellite reading high look alike, and fall onto Maine's coast
 * where the five anchors stand. Each anchor's passes fly into one swarm, which
 * parts into a strip for each, with the 5 cm band round the median of their
 * medians, and the reading slides by that median onto the agency's zero.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { sprung } from './eased.ts'
import { EASE, clock, run } from './timeline.ts'
import { bridge } from './yardstick-bridge.ts'
import { chart, claims } from './yardstick-chart.ts'
import { coast } from './yardstick-coast.ts'
import { OFFSET, type View } from './yardstick-data.ts'
import { clipOf, dots } from './yardstick-dots.ts'
import { RECORDING, SAID, slideAt } from './yardstick-said.ts'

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
    const said = claims(sc)
    sc.tick(s => {
      const now = read(s)
      const moved = slideAt(s.beat, s.now, now)
      const view: View = {
        moved,
        part: sprung(now, SAID.within - 0.5, 0.18, 1.3),
        sh: OFFSET * sprung(moved, SAID.those, 0.2, 1.4),
        z: run(now, SAID.each + 0.45, 1.6, EASE.line)
      }
      shore.paint(now)
      first.paint(now)
      axis.paint(now, view)
      swarm.paint(now, view)
      world.setAttribute('clip-path', now >= SAID.each + 0.45 ? clip : 'none')
      said(now)
    })
  }
}
