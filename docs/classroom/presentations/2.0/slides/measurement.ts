/**
 * Slide 3, one number read two ways: an engineer's cutaway of a pier on a
 * blueprint ground, where the gauge's distance d to the water, the survey's
 * height z of the sensor, and SWOT's height h of the water are dimensioned as
 * they are named and fly into h + d = z along the foot. A second camera in the
 * right column looks down on the same pier, close in while the gauge reads d
 * and the survey sets z, then from orbit as SWOT's swaths pass over the gauge,
 * and on the last beat it folds into the card of the bar, z ± 5 cm.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene, Slide } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import { heading } from '../../stage/type.ts'
import * as cutaway from './cutaway.ts'
import * as cues from './measurement-cues.ts'
import * as lengths from './measurement-lengths.ts'
import { SAID } from './measurement-said.ts'
import { equation } from './equation.ts'
import { above, card, foldWindow, lookDown } from './overhead.ts'

/**
 * The pass along the drawing, at one steady speed: the seconds of the recording
 * at which SWOT sets out from off the stage's left edge and at which it stands
 * over the gauge.
 */
const PASS = { crosses: SAID.crosses, from: -80, sets: SAID.swot - 0.2, to: 1700 } as const

/**
 * SWOT's craft and its beam over the pier. Returns the step that moves them and
 * gives back where the craft stands and how far the window shows its own.
 */
function craftOf(sc: Scene): (s: Scene) => { shown: number; x: number } {
  const craft = sc.g()
  const reach = cutaway.G.surf - cutaway.G.craft - 30
  const beam = sc.el('path', { class: 'tk-beam', d: `M-6 16L6 16L40 ${reach}L-40 ${reach}Z` }, craft)
  site.craft(craft, 0.7)
  const speed = (cutaway.G.sensor.x - PASS.from) / (PASS.crosses - PASS.sets)
  const sets = cues.into(2, PASS.sets)
  const named = cues.into(2, SAID.swot)
  const lit = cues.into(2, PASS.crosses - 1.2)
  const dimmed = cues.into(3, SAID.equals - 0.4)
  const gone = cues.into(3, SAID.equals - 0.2)
  return s => {
    const passing = cues.since(s, 2)
    const closing = cues.since(s, 3)
    const x = clamp(PASS.from + speed * (passing - sets), PASS.from, PASS.to)
    craft.setAttribute('transform', `translate(${x.toFixed(1)} ${cutaway.G.craft})`)
    craft.style.opacity = passing >= sets ? '1' : '0'
    beam.style.opacity = (clamp((passing - lit) / 0.5) * (1 - clamp((closing - dimmed) / 0.6))).toFixed(3)
    return { shown: clamp((passing - named) / 0.6) * (1 - clamp((closing - gone) / 0.6)), x }
  }
}

/**
 * Slide 3 in its five beats: the gauge's distance, the survey's height, SWOT's
 * pass, the equation closed, and the bar.
 */
export const MEASUREMENT: Slide = {
  beats: ['The gauge', 'The survey', 'SWOT', 'The equation', 'The bar'],
  cls: 'tk-measurement',
  name: 'One number, read two ways',

  draw(sc) {
    cutaway.grid(sc)
    const { surf, water } = cutaway.pier(sc)
    heading(sc, 'THE MEASUREMENT', 'One number, read two ways')
    const light = cutaway.gauge(sc)
    const { cone, pings, ripples } = lengths.radar(sc)
    const { dimD, dimH } = lengths.dimensions(sc)
    equation(sc)
    const fly = craftOf(sc)
    const win = above(sc)
    card(sc)
    const tide = { cone, dimD, dimH, light, pings, ripples, surf, water }

    sc.tick(s => {
      lengths.flowTide(tide, cutaway.tideTime(s))
      const { shown, x } = fly(s)
      foldWindow(win, s)
      lookDown(win, s, shown, (x - cutaway.G.sensor.x) * 0.55)
    })
  }
}
