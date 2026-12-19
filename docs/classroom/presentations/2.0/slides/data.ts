/**
 * Slide 6, where SWOT sees Maine: SWOT's tracks wind round the globe a day at
 * a time until the 21-day mesh closes, the globe falls to Maine, and the
 * cycle's passes lay their swaths over the coast. The Kennebec's gauges stand
 * in the one gap, the record's looks due and held are counted, and each gauge
 * is shown by its source.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading }    from '../../stage/type.ts'
import { column }     from './data-column.ts'
import { globe }  from './data-globe.ts'
import { map }        from './data-map.ts'
import { RECORDING, SAID } from './data-said.ts'
import { EASE, clock, run } from './timeline.ts'

/**
 * When the globe starts to fall, how long it takes, and when the passes begin
 * and end landing on the map.
 */
const FALL   = { from: SAID.swaths - 0.3, length: 1.3 } as const
const LANDED = { from: FALL.from + FALL.length + 0.15, to: SAID.kennebec - 1 } as const

/**
 * Slide 6 in its four beats: the mesh and the fall, the gap, the record's
 * counts, and the sources.
 */
export const DATA: Slide = {
  beats : ['The mesh', 'The gap', 'The record', 'The sources'],
  cls   : 'tk-data',
  name  : 'Where SWOT sees Maine',

  draw(sc) {
    const read    = clock(RECORDING)
    const lower   = map(sc, LANDED.from, LANDED.to)
    const ball    = globe(sc, sc.svg)
    const [mx, my] = lower.ch.P({ latitude: 44.4, longitude: -68.9 })
    heading(sc, 'DATA', 'Where SWOT sees Maine')
    const words   = column(sc, lower.marks, sc.svg)
    sc.tick(s => {
      const now   = read(s)
      const day   = 21 * Math.min(1, Math.max(0, (now - SAID.swot) / (FALL.from - SAID.swot)))
      const share = run(now, FALL.from, FALL.length, EASE.inOut)
      ball.paint(day)
      ball.fall(share, mx, my)
      ball.ring.setAttribute('opacity', String(run(now, FALL.from - 0.5, 0.5)))
      ball.group.setAttribute('opacity', String(1 - run(now, FALL.from + FALL.length * 0.4, FALL.length * 0.6)))
      lower.group.setAttribute('opacity', String(run(now, FALL.from + FALL.length * 0.4, FALL.length * 0.6)))
      lower.paint(now)
      words(now, day)
    })
  }
}
