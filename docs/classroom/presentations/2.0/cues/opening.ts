/**
 * A Tide Staff Rises Into the Frame. The water climbs the staff, then
 * gathers into the blue banner the title and the team appear on.
 */
import { node } from '@tidemark/kit/drawing'

import { ENTRANCE } from '../../corner/corner.ts'
import { H, W } from '../../stage/schemas.ts'
import { opacityOf } from '../../stage/svg.ts'
import { type Drawing, share, timed } from './clock.ts'
import { FLOOD, flood } from './opening-water.ts'
import { staff } from './staff.ts'

const START = 3200

/**
 * The opening reads the banner's bounds from the first beat of the chart.
 */
function tide(svg: SVGSVGElement): Drawing {
  const layer = node('g', { 'aria-hidden': true }, svg)
  const ground = node('rect', { fill: 'var(--tm-page)', height: H, width: W }, layer)
  const water = node('g', {}, layer)
  const poured = flood(svg, water)
  const border = staff(svg, layer)
  return {
    dispose: () => layer.remove(),

    frame(ms) {
      layer.style.display = ms >= START + 1400 ? 'none' : ''
      ground.style.opacity = opacityOf(1 - share(ms, START, START + 760))
      water.style.opacity = opacityOf(share(ms, FLOOD, FLOOD + 200) * (1 - share(ms, START + 600, START + 900)))
      border(ms)
      poured(ms)
    }
  }
}

/**
 * The first speaker starts to enter as the chart takes the stage. From `reveal`
 * milliseconds in, the cue uncovers the slide, whose banner has to be drawn by
 * the time the cue's own has faded.
 */
export const OPENING_CUE = {
  ...timed('s01StaffFrame', START + 1400, tide),
  lead: START / 1000 + ENTRANCE.lead,
  reveal: START
}
