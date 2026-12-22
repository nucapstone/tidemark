/**
 * A Tide Staff Rises Into the Frame. The water climbs the staff, then
 * gathers into the blue banner the title and the team appear on.
 */
import { clamp, cubicInOut, cubicOut, lerp, node } from '@tidemark/kit/drawing'

import { ENTRANCE } from '../../corner/corner.ts'
import { H, W } from '../../stage/schemas.ts'
import { opacityOf, uid } from '../../stage/svg.ts'
import { type Drawing, share, timed } from './clock.ts'
import { MARKS, staff } from './staff.ts'

const LIFT = 2422
const SPAN = (2784 - LIFT) / 0.744
const START = 3200

/**
 * The low swells travel from the staff. The marks the lift sounds leave
 * the surface alone as the banner settles flat.
 */
function swell(x: number, ms: number): number {
  const s = ms / 1000
  let y = 14 * Math.sin(x / 170 - s * 2.1) + 6 * Math.sin(x / 67 - s * 3.7 + 1.3) + 2.5 * Math.sin(x / 31 + s * 3.1)
  for (const at of MARKS) {
    const age = ms - at
    if (age < 0 || age > 1100 || at >= LIFT) continue
    y -= 10 * cubicInOut(clamp(age / 80)) * (1 - age / 1100) * Math.exp(-(((x - 24 - age * 0.8) / 120) ** 2))
  }
  return y
}

/** The flood darkens from the pale surface toward the foot of the page. */
function depth(water: SVGGElement): string {
  const id = uid('flood')
  const pool = node('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1 }, node('defs', {}, water))
  node('stop', { offset: 0, 'stop-color': 'light-dark(var(--tm-toronto-pale),var(--tm-toronto))' }, pool)
  node('stop', { offset: 0.3, 'stop-color': 'light-dark(var(--tm-toronto),var(--tm-toronto-deep))' }, pool)
  const deep = 'light-dark(var(--tm-toronto-deep),var(--tm-toronto-night))'
  node('stop', { offset: 1, 'stop-color': deep }, pool)
  return id
}

/**
 * The opening reads the banner's bounds from the first beat of the chart.
 */
function tide(svg: SVGSVGElement): Drawing {
  const layer = node('g', { 'aria-hidden': true }, svg)
  const ground = node('rect', { fill: 'var(--tm-page)', height: H, width: W }, layer)
  const water = node('g', {}, layer)
  const id = depth(water)
  const sea = node('path', { fill: `url(#${id})` }, water)
  const tint = node('path', { class: 'tk-band' }, water)
  const foam = node('path', { fill: 'none', stroke: 'var(--tm-ground-lift)', 'stroke-width': 3 }, water)
  const border = staff(svg, layer)
  const band = svg.querySelector<SVGRectElement>('rect.tk-band')
  const left = Number(band?.getAttribute('x') ?? 36)
  const top = Number(band?.getAttribute('y') ?? 36)
  const wide = Number(band?.getAttribute('width') ?? W - 2 * left)
  const foot = top + Number(band?.getAttribute('height') ?? 264)
  return {
    dispose: () => layer.remove(),

    frame(ms) {
      layer.style.display = ms >= START + 950 ? 'none' : ''
      ground.style.opacity = opacityOf(1 - share(ms, START, START + 760))
      water.style.opacity = opacityOf(share(ms, 621, 821) * (1 - share(ms, START + 600, START + 900)))
      border(ms)
      const f = cubicInOut(share(ms, 621, 2160))
      const lift = cubicInOut(share(ms, LIFT, LIFT + SPAN))
      const floor = cubicInOut(share(ms, LIFT, LIFT + 0.93 * SPAN))
      const sides = cubicInOut(share(lift, 0.7, 1))
      const x0 = left * sides
      const x1 = lerp(W, left + wide, sides)
      const level = lerp(lerp(H + 20, 430, f), top, lift)
      const bed = lerp(H + 30, foot, floor)
      let front = ''
      let bottom = ''
      for (let k = 0; k <= 80; k++) {
        const x = lerp(x0, x1, k / 80)
        const y = level + (1 - lift) * swell(x, ms)
        const z = bed + (1 - lift) * 0.9 * swell(x, ms + 400)
        front += `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
        bottom = `L${x.toFixed(1)} ${z.toFixed(1)}` + bottom
      }
      sea.setAttribute('d', front + bottom + 'Z')
      tint.setAttribute('d', front + bottom + 'Z')
      tint.style.opacity = opacityOf(cubicOut(share(ms, LIFT, LIFT + SPAN)))
      foam.setAttribute('d', front)
      foam.style.opacity = opacityOf(1 - lift)
    }
  }
}

/**
 * The first speaker starts to enter as the chart takes the stage. From `reveal`
 * milliseconds in, the cue uncovers the slide, whose banner has to be drawn by
 * the time the cue's own has faded.
 */
export const OPENING_CUE = {
  ...timed('s01StaffFrame', START + 950, tide),
  lead   : START / 1000 + ENTRANCE.lead,
  reveal : START
}
