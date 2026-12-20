import { clamp, lerp } from '@tidemark/kit/drawing'

import { RADIANS, fx, prog, rest } from './motion.ts'
import type { Frame, Orb } from './orb.ts'
import { sub, through, toView } from './sphere.ts'
import { ALTITUDE, GLOBE, PASSES, TURN } from './studies.ts'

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
 * The craft at `u` on the orbit, turned along its heading, and dimmed while
 * the globe turns or the craft passes behind it.
 */
function placeCraft(orb: Orb, f: Frame, above: Above, u: number, draw: number): number {
  const [kx, ky, kz, kh] = above(u)
  const [nx, ny] = above(u + 0.02)
  const turning = [1, 2, 3, 4].reduce(
    (share, beat) => share * rest(clamp((Math.abs(f.since[beat]! - TURN / 2) - TURN / 2) / 0.4)),
    1
  )
  const clip = lerp(
    1,
    clamp((f.radius - 12 - Math.hypot(kx - GLOBE.cx, ky - GLOBE.cy)) / 40),
    clamp((f.turned.z - 1) / 0.4)
  )
  const shown = (kz > 0 ? 1 : clamp((kh - 1) / 0.04)) * clip * turning
  orb.craft.setAttribute(
    'transform',
    `translate(${fx(kx)} ${fx(ky)}) rotate(${fx(Math.atan2(ny - ky, nx - kx) / RADIANS)}) scale(0.3)`
  )
  orb.craft.setAttribute('opacity', fx(shown * clamp((draw - 0.5) / 0.3)))
  return turning
}

/**
 * The trail the craft leaves behind it on the globe in views after the first.
 */
function trailOrb(orb: Orb, f: Frame, view: number, pass: Pass, u: number, turning: number): void {
  let trail = ''
  if (view > 0) {
    const from = Math.max(u - 1, pass.u0 + pass.pace * (f.lapse(pass.when) - f.since[view]! + TURN))
    for (let v = from; v <= u; v += 0.01) {
      const [x, y, z] = f.P(...sub(pass.node, v))
      if (z > 0) trail += `${trail ? 'L' : 'M'}${fx(x)} ${fx(y)}`
    }
  }
  orb.track.setAttribute('d', trail || 'M0 0')
  orb.track.setAttribute('opacity', fx(trail ? 0.85 * turning : 0))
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
  const u = pass.u0 + pass.pace * f.lapse(pass.when)
  const draw = prog(f.lapse('checked') - 1, 1.4, true)
  ringOrbit(orb, above, u, draw, 1 - prog(f.since[1]! - 0.2, 0.7))
  trailOrb(orb, f, view, pass, u, placeCraft(orb, f, above, u, draw))
}
