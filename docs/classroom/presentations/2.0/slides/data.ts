/**
 * Slide 6, where SWOT sees Maine: SWOT's tracks wind round the globe a day at
 * a time until the 21-day mesh closes, the globe falls to Maine, and the
 * cycle's passes lay their swaths over the coast. The Kennebec's gauges stand
 * in the one gap, the record's looks due and held are counted, and each gauge
 * is shown by its source.
 */
import { sineInOut } from '@tidemark/kit/drawing'

import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { column } from './data-column.ts'
import { globe } from './data-globe.ts'
import { map } from './data-map.ts'
import { RECORDING, SAID } from './data-said.ts'
import { EASE, clock, run } from './timeline.ts'

/**
 * When the globe starts to fall, how long it takes, and when the passes begin
 * and end landing on the map. The mesh closes as the fall starts.
 */
const FALL = { from: SAID.swaths - 0.28, length: 1.17 } as const
const LANDED = { from: SAID.swaths + 1.2, to: SAID.swaths + 2.45 } as const
/**
 * The second the first day of the mesh starts, the place on the map the globe
 * falls to, and the share of the fall gone before the globe starts to hand
 * over to the map and the seconds that takes.
 */
const WOUND = SAID.swot + 0.08
const LANDFALL = { latitude: 44.35, longitude: -69 } as const
const HANDOVER = { length: 0.22, share: 0.4 } as const

/**
 * Slide 6 in its four beats: the mesh and the fall, the gap, the record's
 * counts, and the sources.
 */
export const DATA: Slide = {
  beats: ['The mesh', 'The gap', 'The record', 'The sources'],
  cls: 'tk-data',
  name: 'Where SWOT sees Maine',

  draw(sc) {
    const read = clock(RECORDING)
    const lower = map(sc, LANDED.from, LANDED.to)
    const sky = sc.g()
    const ball = globe(sc, lower.ch, sky)
    const [mx, my] = lower.ch.P(LANDFALL)
    heading(sc, 'DATA', 'Where SWOT sees Maine')
    const words = column(sc, lower.marks, sc.svg)
    sc.tick(s => {
      const now = read(s)
      const day = 21 * run(now, WOUND, FALL.from - WOUND, EASE.line)
      const share = run(now, FALL.from, FALL.length, sineInOut)
      const gone = run(now, FALL.from + FALL.length * HANDOVER.share, HANDOVER.length, EASE.line)
      ball.paint(day)
      ball.fall(run(now, 0, SAID.swaths, EASE.inOut), share, mx, my)
      // The falling globe takes the map's own fade at the panel's edges.
      if (share > 0.02) sky.setAttribute('mask', lower.fadeMask)
      else sky.removeAttribute('mask')
      ball.ring.setAttribute(
        'opacity',
        String(run(now, FALL.from - 0.5, 0.5) - run(now, FALL.from + 1, 0.2, EASE.line))
      )
      ball.body.setAttribute('opacity', String(1 - gone))
      lower.group.setAttribute('opacity', String(gone))
      lower.paint(now)
      words(now, day)
    })
  }
}
