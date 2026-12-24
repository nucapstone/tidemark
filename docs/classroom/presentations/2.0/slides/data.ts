/**
 * Slide 6, where SWOT sees Maine: SWOT's tracks wind round the globe a day at
 * a time until the 21-day mesh closes, the globe falls to Maine, and the
 * cycle's passes lay their swaths over the coast. The Kennebec's gauges stand
 * in the one gap, the record's looks due and held are counted, and each gauge
 * is shown by its source.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { column } from './data-column.ts'
import { FALL } from './data-fall.ts'
import { MAINE, globe } from './data-globe.ts'
import { PANEL, map, readyVeil } from './data-map.ts'
import { RECORDING, SAID } from './data-said.ts'
import { tiltAt, tipped } from './data-tilt.ts'
import { glide } from './eased.ts'
import { EASE, clock, run } from './timeline.ts'

/**
 * The second the mesh closes and the globe starts to fall, and when the passes
 * begin and end landing on the map.
 */
const CLOSED = SAID.swaths - 0.3
const LANDED = { from: SAID.swaths + 1.15, to: SAID.kennebec - 2.825 } as const

/**
 * Slide 6 in its four beats: the mesh and the fall, the gap, the record's
 * counts, and the sources.
 */
export const DATA: Slide = {
  ahead: readyVeil,
  beats: ['The mesh', 'The gap', 'The record', 'The sources'],
  cls: 'tk-data',
  name: 'Where SWOT sees Maine',

  draw(sc) {
    const read = clock(RECORDING)
    const lower = map(sc, LANDED.from, LANDED.to)
    const sky = sc.g()
    const ball = globe(sc, lower.ch, sky)
    const about = lower.ch.P(MAINE)
    heading(sc, 'DATA', 'Where SWOT sees Maine')
    const words = column(sc, lower.marks, sc.svg)
    sc.tick(s => {
      const now = read(s)
      const day = 21 * run(now, SAID.swot, CLOSED - SAID.swot, EASE.line)
      const p = run(now, CLOSED, FALL, EASE.line)
      const angle = tiltAt(now, LANDED.to)
      const shown = run(now, CLOSED - 0.5, 0.5, glide)
      const opacity = ball.paint(day, point => tipped(point, about, angle), p, PANEL, shown, about)
      // The falling globe takes the map's own fade at the panel's edges.
      if (p > 0 && p < 1) sky.setAttribute('mask', lower.fadeMask)
      else sky.removeAttribute('mask')
      // WebKit draws the masks under a fully clear group, and the landed globe is one.
      sky.style.display = p < 1 ? '' : 'none'
      lower.group.setAttribute('opacity', opacity.toFixed(3))
      // The veil is a separate image, so it stays over the sea while the land is hidden.
      lower.land.style.visibility = p < 1 ? 'hidden' : ''
      lower.paint(now)
      words(now, day)
    })
  }
}
