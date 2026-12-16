/**
 * Slide 3, one number read two ways: an engineer's cutaway of a pier on a
 * blueprint ground, where the gauge's distance d to the water, the survey's
 * height z of the sensor, and SWOT's height h of the water are dimensioned on
 * their beats and fly into h + d = z along the foot. A second camera in the
 * right column looks down on the same pier, close in while the gauge reads d
 * and the survey sets z, then from orbit as SWOT's swaths pass over the gauge,
 * and on the last beat it folds into the card of the bar, z ± 5 cm.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene, Slide }                                              from '../../beats/scene.ts'
import * as site                                                          from '../../stage/site.ts'
import { heading }                                                        from '../../stage/type.ts'
import { G, dimensions, ease, flowTide, gauge, grid, pier, radar }        from './cutaway.ts'
import { equation }                                                       from './equation.ts'
import { above, card, foldWindow, lookDown }                              from './overhead.ts'

/**
 * The pass's path along the drawing.
 */
const PASS = { from: -80, to: 1700 } as const

/**
 * SWOT's craft and its beam over the pier, flying in on the third beat and out
 * across the drawing. Returns the step that moves them.
 */
function craftOf(sc: Scene): (s: Scene) => { shown: number, x: number } {
  const craft = sc.g()
  const beam  = sc.el('path', { class: 'tk-beam', d: `M-6 16L6 16L40 ${G.surf - G.craft - 30}L-40 ${G.surf - G.craft - 30}Z` }, craft)
  site.craft(craft, 0.7)
  return s => {
    const approach = s.p(2, 9, 0.5, clamp)
    const across   = s.p(3, 6, 0, clamp)
    const x        = PASS.from + (G.sensor.x - PASS.from) * approach + (PASS.to - G.sensor.x) * across
    const shown    = s.p(2, 0.6, 0.3, clamp) * (1 - s.p(3, 0.6, 3, clamp))
    craft.setAttribute('transform', `translate(${x.toFixed(1)} ${G.craft})`)
    craft.style.opacity = shown.toFixed(3)
    beam.style.opacity  = (clamp(approach * 2 - 1) * (1 - s.p(3, 0.6, 2.4, clamp))).toFixed(3)
    return { shown, x }
  }
}

/**
 * Slide 3 in its five beats: the gauge's distance, the survey's height, SWOT's
 * pass, the equation closed, and the bar.
 */
export const MEASUREMENT: Slide = {
  beats : ['The gauge', 'The survey', 'SWOT', 'The equation', 'The bar'],
  cls   : 'tk-measurement',
  name  : 'One number, read two ways',

  draw(sc) {
    grid(sc)
    const { surf, water } = pier(sc)
    heading(sc, 'THE MEASUREMENT', 'One number, read two ways')
    const light = gauge(sc)
    const { cone, pings, ripples } = radar(sc)
    const { dimD, dimH, stack }    = dimensions(sc)
    equation(sc)
    const fly = craftOf(sc)
    const win = above(sc)
    card(sc)
    const tide = { cone, dimD, dimH, light, pings, ripples, surf, water }

    sc.tick(s => {
      stack.setAttribute('transform', `translate(${((G.dim.h - G.dim.d) * ease(s.p(3, 1, 0.5, v => v))).toFixed(1)} 0)`)
      flowTide(tide, s.seconds())
      const { shown, x } = fly(s)
      if (foldWindow(win, s) <= 0.5) lookDown(win, s, (x - G.sensor.x) * 0.55, shown)
    })
  }
}
