import { type Point, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { fx, prog, rest } from './motion.ts'
import type { Frame, Orb } from './orb.ts'
import { type Spot, sub, through, toView } from './sphere.ts'
import { ALTITUDE, GLOBE, LEADS, PASSES, TURN } from './studies.ts'

/**
 * SWOT's parts, posed one by one, and the direction across its track that the
 * boom last lay in on the screen.
 */
export interface Craft {
  across: Point
  boom: SVGGElement
  bus: SVGRectElement
  group: SVGGElement
  nadir: SVGPathElement
}

/**
 * The pass the orbit flies in the current view.
 */
type Pass = (typeof PASSES)[number] & { node: number; u0: number }

/**
 * The craft's position above the globe for an argument `u` of the orbit, with
 * its depth and its height in the globe's radii.
 */
type Above = (u: number) => readonly [number, number, number, number]

/**
 * The craft's place over the globe on `pass`, seen from the frame's pose.
 */
function aloft(f: Frame, pass: Pass): Above {
  const look = toView(f.turned.lon, f.turned.lat)
  return u => {
    const [x, y, z] = look(...sub(pass.node, u))
    return [GLOBE.cx + f.zoomed * ALTITUDE * x, GLOBE.cy - f.zoomed * ALTITUDE * y, z, ALTITUDE * Math.hypot(x, y)]
  }
}

/**
 * A linear map of the screen, its four entries in the order `matrix()` takes
 * them, with no translation.
 */
const matrix = (...entries: number[]): string => `matrix(${entries.map(v => v.toFixed(3)).join(' ')} 0 0)`

/**
 * The orbit's ring drawn to `draw` of its length around `u`, its near side
 * apart from its far side, and both faded by `gone`.
 */
function ringOrbit(orb: Orb, above: Above, u: number, draw: number, gone: number): void {
  if (gone > 0 && draw > 0) {
    let near = ''
    let far = ''
    let pen = false
    for (let k = 0; k <= 96 * draw; k++) {
      const [x, y, z] = above(u - Math.PI + (k / 96) * 2 * Math.PI)
      far += `${k ? 'L' : 'M'}${fx(x)} ${fx(y)}`
      if (z > 0) {
        near += `${pen ? 'L' : 'M'}${fx(x)} ${fx(y)}`
        pen = true
      } else pen = false
    }
    orb.front.setAttribute('d', near || 'M0 0')
    orb.back.setAttribute('d', far)
  }
  orb.front.style.opacity = fx(gone * (draw > 0 ? 1 : 0))
  orb.back.style.opacity = fx(gone * draw * 0.8)
}

/**
 * Poses the craft as a nadir-pointing craft flies, from the points under it
 * on the unit sphere now (`here`) and a moment on (`ahead`): its boom across
 * the track and its instrument down at the Earth, each drawn as its projection
 * on the screen.
 */
function poseCraft(craft: Craft, ahead: Spot, here: Spot): void {
  const [hx, hy, hz] = [ahead[0] - here[0], ahead[1] - here[1], ahead[2] - here[2]]
  const pace = Math.hypot(hx, hy, hz) || 1
  const ax = (here[1] * hz - here[2] * hy) / pace
  const ay = (here[2] * hx - here[0] * hz) / pace
  const span = Math.hypot(ax, ay)
  if (span > 0.02) craft.across = [ax / span, -ay / span]
  const [ux, uy] = craft.across
  craft.boom.setAttribute('transform', matrix(ux * span, uy * span, -uy, ux))
  craft.bus.setAttribute('transform', matrix(ux, uy, -uy, ux))
  craft.nadir.setAttribute('transform', matrix(ux, uy, -here[0], here[1]))
}

/**
 * The craft at `u` on the orbit, posed over the point under it, and hidden
 * while the globe turns or the craft passes behind it.
 */
function placeCraft(orb: Orb, f: Frame, pass: Pass, above: Above, u: number, draw: number): number {
  const [kx, ky, kz, kh] = above(u)
  const look = toView(f.turned.lon, f.turned.lat)
  poseCraft(orb.craft, look(...sub(pass.node, u + 0.004)), look(...sub(pass.node, u)))
  const turning = [1, 2, 3, 4].reduce(
    (share, beat) =>
      share * rest(clamp(Math.max(1 - f.since[beat]! / 0.4, (f.since[beat]! - (TURN - LEADS[beat - 1]!)) / 0.4))),
    1
  )
  const clip = lerp(
    1,
    clamp((f.radius - 12 - Math.hypot(kx - GLOBE.cx, ky - GLOBE.cy)) / 40),
    clamp((f.turned.z - 1) / 0.4)
  )
  const shown = (kz > 0 ? 1 : clamp((kh - 1) / 0.04)) * clip * turning
  const scale = 0.28 + 0.05 * rest(clamp((kz + 0.1) / 0.2))
  orb.craft.group.setAttribute('transform', `translate(${fx(kx)} ${fx(ky)}) scale(${scale.toFixed(3)})`)
  orb.craft.group.setAttribute('opacity', fx(shown * clamp((draw - 0.5) / 0.3)))
  return turning
}

/**
 * The trail the craft leaves behind it on the globe in views after the first.
 */
function trailOrb(orb: Orb, f: Frame, view: number, pass: Pass, u: number, turning: number): void {
  let trail = ''
  if (view > 0) {
    const landed = f.lapse(pass.when) - pass.after - f.since[view]! + TURN - (LEADS[view - 1] ?? 0)
    const from = Math.max(u - 1, pass.u0 + pass.pace * landed)
    for (let v = from; v <= u; v += 0.01) {
      const [x, y, z] = f.P(...sub(pass.node, v))
      if (z > 0) trail += `${trail ? 'L' : 'M'}${fx(x)} ${fx(y)}`
    }
  }
  orb.track.setAttribute('d', trail || 'M0 0')
  orb.track.setAttribute('opacity', fx(trail ? 0.85 * turning : 0))
}

/**
 * SWOT under `parent`: the instrument, the boom with a panel at each end, and
 * the bus over them, each posed on its own.
 */
export function buildCraft(sc: Scene, parent: Element): Craft {
  const group = sc.g({ class: 'craft' }, parent)
  const nadir = sc.el('path', { d: 'M-4 9L4 9L7 15L-7 15Z' }, group)
  const boom = sc.g({}, group)
  sc.el('path', { d: 'M-56 0H56' }, boom)
  for (const x of [-56, 56]) sc.el('rect', { height: 22, rx: 2, width: 5, x: x - 2.5, y: -11 }, boom)
  const bus = sc.el('rect', { height: 18, rx: 2.5, width: 18, x: -9, y: -9 }, group)
  return { across: [1, 0], boom, bus, group, nadir }
}

/**
 * SWOT's orbit and craft for the frame: the pass of the view the globe has
 * turned most of the way to, its ring drawn on the first beat and fading as
 * the turns begin.
 */
export function flyOrbit(orb: Orb, f: Frame): void {
  const view = [1, 2, 3, 4].reduce((n, beat) => (f.since[beat]! > TURN / 2 ? beat : n), 0)
  const spec = PASSES[view]!
  const pass: Pass = { ...through(spec.at), ...spec }
  const above = aloft(f, pass)
  const u = pass.u0 + pass.pace * (f.lapse(pass.when) - pass.after)
  const draw = prog(f.lapse('checked') + 0.2, 1.4, true)
  ringOrbit(orb, above, u, draw, 1 - prog(f.since[1]!, 0.7))
  trailOrb(orb, f, view, pass, u, placeCraft(orb, f, pass, above, u, draw))
}
