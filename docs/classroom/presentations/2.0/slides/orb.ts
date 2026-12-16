/**
 * Slide 4's globe: the sphere with its land and graticule, SWOT's orbit and
 * craft over it, the studies' marks on it, and the ring that picks out each
 * study's place.
 */
import { type Point, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene }                                     from '../../beats/scene.ts'
import * as site                                          from '../../stage/site.ts'
import { type Glyph, glyph }                              from './glyph.ts'
import { RADIANS, fx, ping, prog, rest }                  from './motion.ts'
import { type Projector, type Spot, coastline, globe, graticule, sub, through, toView } from './sphere.ts'
import { ALTITUDE, FAN, FOCUS, GLOBE, HAY, MAINE, OPENS, PASSES, RAY, TURN, VIEWS, type Moment, type View } from './studies.ts'

/**
 * One frame's reading of the slide: the seconds into each beat, the globe's
 * pose and projection, and the seconds since each spoken moment.
 */
export interface Frame {
  lapse : (key: Moment) => number
  P     : Projector
  radius: number
  sec   : number
  since : readonly number[]
  turned: View
  zoomed: number
}

/**
 * One study's marks on the globe: its group and each site's mark and ring.
 */
interface Marks {
  group: SVGGElement
  items: { at: Point, halo: SVGElement, part: SVGGElement }[]
}

/**
 * The pass the orbit flies in the current view.
 */
type Pass = (typeof PASSES)[number] & { node: number, u0: number }

/**
 * The craft's position above the globe for an argument `u` of the orbit, with
 * its depth and its height in the globe's radii.
 */
type Above = (u: number) => readonly [number, number, number, number]

/**
 * Where a study's marks sit, each with a ring that pings.
 */
function marksOf(sc: Scene, parent: Element, list: readonly Point[], kind: Glyph, ring: string): Marks {
  const group = sc.g({}, parent)
  const items = list.map(at => {
    const part = sc.g({}, group)
    const halo = sc.el('circle', { class: `tk-ring ${ring}`, r: 8 }, part)
    glyph(sc, kind, part)
    return { at, halo, part }
  })
  return { group, items }
}

/**
 * The globe's parts in the order they stand: the halo and the orbit's far
 * side, the sea and the land clipped to its disc, the studies' marks, and the
 * orbit's near side with the craft over it.
 */
export function buildOrb(sc: Scene) {
  const stage = sc.g({}, sc.g({}))
  const halo  = sc.el('circle', { class: 'tk-globe-halo', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r * 1.16 }, stage)
  const back  = sc.el('path', { class: 'tk-orbit tk-orbit-back' }, stage)
  const sea   = sc.el('circle', { class: 'tk-globe-sea', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r }, stage)
  const discId = sc.id('disc')
  const disc   = sc.el('circle', { cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r - 1.5 }, sc.el('clipPath', { id: discId }, sc.defs))
  const inner  = sc.g({ 'clip-path': `url(#${discId})` }, stage)
  const grat   = sc.el('path', { class: 'tk-grat' }, inner)
  const coast  = sc.el('path', { class: 'tk-land' }, inner)
  const world  = sc.el('circle', { class: 'tk-orbit tk-world', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r + 18 }, stage)
  const marks  = sc.g({}, inner)
  const front  = sc.el('path', { class: 'tk-orbit tk-orbit-front', pathLength: 1 }, stage)
  const craft  = sc.g({}, stage)
  site.craft(craft, 0.5)
  const hay    = marksOf(sc, marks, HAY, 'buoy', 'tk-ring-blue')
  const fan    = marksOf(sc, marks, FAN, 'station', 'tk-ring-blue')
  const ray    = marksOf(sc, marks, RAY, 'staff', 'tk-ring-warm')
  const track  = sc.el('path', { class: 'tk-track' }, inner)
  const maine  = sc.g({}, marks)
  const ripple = sc.el('circle', { class: 'tk-ring tk-ring-warm', r: 12 }, maine)
  glyph(sc, 'pier', sc.g({ transform: 'scale(1.4)' }, maine))
  const focus  = sc.el('circle', { class: 'tk-ring tk-ring-blue tk-focus', r: 40 }, inner)
  return { back, coast, craft, disc, fan, focus, front, grat, halo, hay, maine, ray, ripple, sea, seen: '', stage, track, world }
}

export type Orb = ReturnType<typeof buildOrb>

/**
 * The frame at `sec` seconds into the slide, with `since` seconds into each
 * beat: the globe turned toward the beat's place and sized by its zoom.
 */
export function pose(since: readonly number[], sec: number, lapse: Frame['lapse']): Frame {
  const turned = VIEWS.slice(1).reduce<View>((view, to, index) => {
    const p   = prog(since[index + 1]!, TURN, true)
    const lon = view.lon + (((to.lon - view.lon + 540) % 360) - 180) * p
    return { lat: lerp(view.lat, to.lat, p), lon, z: view.z * (to.z / view.z) ** p }
  }, VIEWS[0]!)
  const radius = GLOBE.r * lerp(0.9, 1, prog(since[0]!, 1.6))
  const zoomed = radius * turned.z
  return { lapse, P: globe(turned, zoomed), radius, sec, since, turned, zoomed }
}

/**
 * The globe sized for the frame, fading in on the first beat, with its
 * graticule and land redrawn once the pose moves.
 */
export function sizeOrb(orb: Orb, f: Frame): void {
  orb.stage.setAttribute('opacity', fx(prog(f.since[0]!, 0.7)))
  orb.sea.setAttribute('r', fx(f.radius))
  orb.disc.setAttribute('r', fx(f.radius - 1.5))
  orb.halo.setAttribute('r', fx(f.radius * 1.16))
  orb.world.setAttribute('r', fx(f.radius + 18))
  const turn = `${f.turned.lon.toFixed(2)} ${f.turned.lat.toFixed(2)} ${f.zoomed.toFixed(1)}`
  if (turn === orb.seen) return
  orb.seen = turn
  orb.grat.setAttribute('d', graticule(f.P))
  orb.coast.setAttribute('d', coastline(f.P))
}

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
    let far  = ''
    let pen  = false
    for (let k = 0; k <= 96 * draw; k++) {
      const [x, y, z] = above(u - Math.PI + k / 96 * 2 * Math.PI)
      far += `${k ? 'L' : 'M'}${fx(x)} ${fx(y)}`
      if (z > 0) {
        near += `${pen ? 'L' : 'M'}${fx(x)} ${fx(y)}`
        pen   = true
      } else pen = false
    }
    orb.front.setAttribute('d', near || 'M0 0')
    orb.back.setAttribute('d', far)
  }
  orb.front.style.opacity = fx(gone * (draw > 0 ? 1 : 0))
  orb.back.style.opacity  = fx(gone * draw * 0.8)
}

/**
 * The craft at `u` on the orbit, turned along its heading, and dimmed while
 * the globe turns or the craft passes behind it.
 */
function placeCraft(orb: Orb, f: Frame, above: Above, u: number, draw: number): number {
  const [kx, ky, kz, kh] = above(u)
  const [nx, ny]         = above(u + 0.02)
  const turning = [1, 2, 3, 4].reduce((share, beat) => share * rest(clamp((Math.abs(f.since[beat]! - TURN / 2) - TURN / 2) / 0.4)), 1)
  const clip    = lerp(1, clamp((f.radius - 12 - Math.hypot(kx - GLOBE.cx, ky - GLOBE.cy)) / 40), clamp((f.turned.z - 1) / 0.4))
  const shown   = (kz > 0 ? 1 : clamp((kh - 1) / 0.04)) * clip * turning
  orb.craft.setAttribute('transform', `translate(${fx(kx)} ${fx(ky)}) rotate(${fx(Math.atan2(ny - ky, nx - kx) / RADIANS)}) scale(0.3)`)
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
  const view  = [1, 2, 3, 4].reduce((n, beat) => f.since[beat]! > TURN / 2 ? beat : n, 0)
  const spec  = PASSES[view]!
  const pass: Pass = { ...through(spec.at), ...spec }
  const above = aloft(f, pass)
  const u     = pass.u0 + pass.pace * f.lapse(pass.when)
  const draw  = prog(f.lapse('checked') - 1, 1.4, true)
  ringOrbit(orb, above, u, draw, 1 - prog(f.since[1]! - 0.2, 0.7))
  trailOrb(orb, f, view, pass, u, placeCraft(orb, f, above, u, draw))
}

/**
 * One study's marks dealt onto the globe from `at` seconds, each `step`
 * after the one before and lifted by `hop`.
 */
function deal(marks: Marks, f: Frame, at: number, step: number, hop: (k: number) => number): void {
  marks.items.forEach((item, k) => {
    const [x, y, z] = f.P(...item.at)
    const p = prog(at + (-k * step), 0.7, true)
    item.part.setAttribute('transform', `translate(${fx(x)} ${fx(y + hop(k))}) scale(${Math.max(0.001, p).toFixed(3)})`)
    item.part.setAttribute('opacity', fx(rest(clamp((z - 0.02) / 0.1)) * clamp(p * 3)))
  })
}

/**
 * The studies' marks for the frame: each study's in turn, dimmed once the next
 * begins, and Maine's with its ripple.
 */
export function placeMarks(orb: Orb, f: Frame): void {
  const { lapse } = f
  orb.hay.group.setAttribute('opacity', fx(lerp(1, 0.3, prog(lapse('fan'), 0.7))))
  orb.fan.group.setAttribute('opacity', fx(lerp(1, 0.3, prog(lapse('ray'), 0.7))))
  orb.ray.group.setAttribute('opacity', fx(lerp(1, 0.3, prog(lapse('none'), 0.7))))
  deal(orb.hay, f, lapse('buoys') + 0.2, -0.09, k => 2.5 * Math.sin(f.sec * 2.4 + k * 1.7))
  deal(orb.fan, f, lapse('noaa'), -0.07, () => 0)
  deal(orb.ray, f, lapse('ray') + 0.4, -0.06, k => -14 * Math.sin(Math.PI * prog(lapse('jumps') - k * 0.045, 0.52, true)))
  orb.hay.items.forEach((item, k) => ping(item.halo, lapse('buoys') - 0.4 - k * 0.26 + 0.8, 8, 30))
  orb.ray.items.forEach((item, k) => ping(item.halo, lapse('jumps') - k * 0.045 - 0.1 + 0.52 - 0.52, 7, 26, 0.9))
  const [mx, my, mz] = f.P(...MAINE)
  const mp = prog(lapse('neu'), 0.8, true)
  orb.maine.setAttribute('transform', `translate(${fx(mx)} ${fx(my)}) scale(${Math.max(0.001, mp).toFixed(3)})`)
  orb.maine.setAttribute('opacity', fx(rest(clamp(mz / 0.1)) * clamp(mp * 3)))
  const rp = lapse('neu') > 0 ? (lapse('neu') / 1.7) % 1 : 0
  orb.ripple.setAttribute('r', fx(12 + 30 * rp))
  orb.ripple.setAttribute('opacity', fx(lapse('neu') > 0 ? 0.9 * (1 - rp) * clamp(rp * 8) : 0))
}

/**
 * The ring that picks out the place of entry `act`, and the dashed ring round
 * the whole globe for the Atlantic's study.
 */
export function aimFocus(orb: Orb, f: Frame, act: number): void {
  const { lapse } = f
  const aim   = act >= 0 ? FOCUS[act] : null
  const lands = prog(act >= 0 ? lapse(OPENS[act]!) - (TURN - 0.3) : -1, 0.7, true)
  const fade  = act >= 0 && act < 3 ? 1 - prog(lapse(OPENS[act + 1]!) + 0.3, 0.3, true) : 1
  if (aim) {
    const [x, y, z]: Spot = f.P(aim.at[0], aim.at[1])
    orb.focus.setAttribute('cx', fx(x))
    orb.focus.setAttribute('cy', fx(y))
    orb.focus.setAttribute('r', fx(aim.r * Math.max(0.001, lands)))
    orb.focus.setAttribute('opacity', fx(rest(clamp(z / 0.1)) * clamp(lands * 3) * fade))
  } else orb.focus.setAttribute('opacity', '0')
  orb.world.setAttribute('opacity', fx(clamp((act === 2 ? lands : 0) * 1.5) * fade))
  orb.world.style.strokeDashoffset = fx(-f.sec * 14)
}
