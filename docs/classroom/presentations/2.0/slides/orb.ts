/**
 * Slide 4's globe: the sphere with its land and graticule, SWOT's orbit and
 * craft over it, the studies' marks on it, and the ring that picks out each
 * study's place.
 */
import { type Point, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { ramp } from '../../stage/svg.ts'
import { type Glyph, glyph } from './glyph.ts'
import { fx, ping, prog, rest } from './motion.ts'
import { buildCraft } from './orbit.ts'
import { type Projector, type Spot, coastline, globe, graticule } from './sphere.ts'
import {
  EVE,
  FAN,
  FOCUS,
  GLOBE,
  HAY,
  LEADS,
  MAINE,
  OPENS,
  RAY,
  TURN,
  VIEWS,
  type Moment,
  type View
} from './studies.ts'

/**
 * A turn of the globe: the seconds since it opened, negative before, and the
 * seconds it takes.
 */
export interface Turn {
  at: number
  length: number
}

/**
 * One frame's reading of the slide: the seconds into each beat, the globe's
 * turns, pose, and projection, the seconds since each spoken moment, and the
 * seconds before a turn over which the marks it leaves behind fade.
 */
export interface Frame {
  eve: Record<keyof typeof EVE, number>
  lapse: (key: Moment) => number
  P: Projector
  radius: number
  sec: number
  since: readonly number[]
  turned: View
  turns: readonly Turn[]
  zoomed: number
}

/**
 * One study's marks on the globe: its group and each site's mark and ring.
 */
interface Marks {
  group: SVGGElement
  items: { at: Point; halo: SVGElement | null; part: SVGGElement }[]
}

/**
 * Where a study's marks sit, each with a ring that pings where `ring` names
 * its class.
 */
function marksOf(sc: Scene, parent: Element, list: readonly Point[], kind: Glyph, ring?: string): Marks {
  const group = sc.g({}, parent)
  const items = list.map(at => {
    const part = sc.g({}, group)
    const halo = ring ? sc.el('circle', { class: `tk-ring ${ring}`, r: 8 }, part) : null
    glyph(sc, kind, part)
    return { at, halo, part }
  })
  return { group, items }
}

/**
 * A disc of radius `r` about the globe's center, washed from `alpha` at its
 * center to nothing at its rim in the color the sheet gives the class `stop`.
 */
function washed(sc: Scene, alpha: number, parent: Element, r: number, stop: string): SVGCircleElement {
  const id = sc.id('wash')
  const stops = [
    [0, alpha],
    [0.55, alpha * 0.45],
    [1, 0]
  ] as const
  ramp('radialGradient', { gradientUnits: 'objectBoundingBox', id }, stops, sc.defs, stop)
  return sc.el('circle', { cx: GLOBE.cx, cy: GLOBE.cy, fill: `url(#${id})`, r }, parent)
}

/**
 * The globe's parts in the order they stand: the halo and the orbit's far
 * side, the sea and the land clipped to its disc, the studies' marks, and the
 * orbit's near side with the craft over it.
 */
export function buildOrb(sc: Scene) {
  const stage = sc.g({}, sc.g({}))
  const halo = washed(sc, 0.36, stage, GLOBE.r * 1.16, 'tk-halo-stop')
  const back = sc.el('path', { class: 'tk-orbit tk-orbit-back' }, stage)
  const sea = sc.el('circle', { class: 'tk-globe-sea', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r }, stage)
  const discId = sc.id('disc')
  const disc = sc.el(
    'circle',
    { cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r - 1.5 },
    sc.el('clipPath', { id: discId }, sc.defs)
  )
  const inner = sc.g({ 'clip-path': `url(#${discId})` }, stage)
  const grat = sc.el('path', { class: 'tk-grat' }, inner)
  const coast = sc.el('path', { class: 'tk-land' }, inner)
  const shade = washed(sc, 0.38, inner, GLOBE.r, 'tk-shade-stop')
  const world = sc.el('circle', { class: 'tk-orbit tk-world', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r + 18 }, stage)
  const marks = sc.g({}, inner)
  const front = sc.el('path', { class: 'tk-orbit tk-orbit-front', pathLength: 1 }, stage)
  const craft = buildCraft(sc, stage)
  const hay = marksOf(sc, marks, HAY, 'buoy', 'tk-ring-blue')
  const fan = marksOf(sc, marks, FAN, 'station')
  const ray = marksOf(sc, marks, RAY, 'staff', 'tk-ring-warm')
  const track = sc.el('path', { class: 'tk-track' }, inner)
  const maine = sc.g({}, marks)
  const ripple = sc.el('circle', { class: 'tk-ring tk-ring-warm', r: 12 }, maine)
  glyph(sc, 'pier', sc.g({ transform: 'scale(1.4)' }, maine))
  const focus = sc.el('circle', { class: 'tk-ring tk-ring-blue tk-focus', r: 40 }, inner)
  return {
    back,
    coast,
    craft,
    disc,
    fan,
    focus,
    front,
    grat,
    halo,
    hay,
    maine,
    ray,
    ripple,
    sea,
    seen: '',
    shade,
    stage,
    track,
    world
  }
}

export type Orb = ReturnType<typeof buildOrb>

/**
 * The frame at `sec` seconds into the slide, with `since` seconds into each
 * beat: the globe turned toward the beat's place and sized by its zoom. On the
 * recorded talk, where `talked` holds, each turn opens before its study is
 * named.
 */
export function pose(lapse: Frame['lapse'], sec: number, since: readonly number[], talked: boolean): Frame {
  const turns = OPENS.map((key, k) =>
    talked ? { at: lapse(key) + LEADS[k]!, length: TURN } : { at: lapse(key), length: TURN - LEADS[k]! }
  )
  const turned = VIEWS.slice(1).reduce<View>((view, to, index) => {
    const p = prog(turns[index]!.at, turns[index]!.length, true)
    const lon = view.lon + (((to.lon - view.lon + 540) % 360) - 180) * p
    return { lat: lerp(view.lat, to.lat, p), lon, z: view.z * (to.z / view.z) ** p }
  }, VIEWS[0]!)
  const radius = GLOBE.r * lerp(0.9, 1, prog(since[0]!, 1.6))
  const zoomed = radius * turned.z
  const eve = talked ? EVE : { craft: 0, orbit: 0, ring: 0 }
  return { eve, lapse, P: globe(turned, zoomed), radius, sec, since, turned, turns, zoomed }
}

/**
 * The globe sized for the frame, fading in on the first beat, with its
 * graticule and land redrawn once the pose moves.
 */
export function sizeOrb(orb: Orb, f: Frame): void {
  orb.stage.setAttribute('opacity', fx(prog(f.since[0]!, 0.7)))
  orb.sea.setAttribute('r', fx(f.radius))
  orb.shade.setAttribute('r', fx(f.radius))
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
 * One study's marks dealt onto the globe from `at` seconds, each `step`
 * after the one before and lifted by `hop`.
 */
function deal(marks: Marks, f: Frame, at: number, step: number, hop: (k: number) => number): void {
  marks.items.forEach((item, k) => {
    const [x, y, z] = f.P(...item.at)
    const p = prog(at - k * step, 0.7, true)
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
  deal(orb.hay, f, lapse('buoys') + 0.2, 0.09, k => 2.5 * Math.sin(f.sec * 2.4 + k * 1.7))
  deal(orb.fan, f, lapse('noaa'), 0.07, () => 0)
  deal(
    orb.ray,
    f,
    lapse('ray') - 0.4,
    0.06,
    k => -14 * Math.sin(Math.PI * prog(lapse('jumps') - k * 0.045, 0.52, true))
  )
  orb.hay.items.forEach((item, k) => ping(item.halo!, lapse('buoys') - 0.4 - k * 0.26, 8, 30))
  orb.ray.items.forEach((item, k) => {
    const jumped = prog(lapse('jumps') - k * 0.045 - 0.12, 0.28)
    item.part.style.setProperty('--tk-jumped', `${Math.round(100 * jumped)}%`)
    ping(item.halo!, lapse('jumps') - k * 0.045 - 0.42, 7, 26, 0.9)
  })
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
 * the whole globe for the Atlantic's study, each fading out as the turn to the
 * entry after it opens.
 */
export function aimFocus(orb: Orb, f: Frame, act: number): void {
  const { lapse, turns } = f
  const held = act > 0 && lapse(OPENS[act]!) < 0.3 ? act - 1 : act
  const aim = held >= 0 ? FOCUS[held] : null
  const lands = prog(held >= 0 ? turns[held]!.at - (turns[held]!.length - 0.3) : -1, 0.7, true)
  const fade = held >= 0 && held < 3 ? 1 - prog(turns[held + 1]!.at + f.eve.ring, 0.3, true) : 1
  if (aim) {
    const [x, y, z]: Spot = f.P(aim.at[0], aim.at[1])
    orb.focus.setAttribute('cx', fx(x))
    orb.focus.setAttribute('cy', fx(y))
    orb.focus.setAttribute('r', fx(aim.r * Math.max(0.001, lands)))
    orb.focus.setAttribute('opacity', fx(rest(clamp(z / 0.1)) * clamp(lands * 3) * fade))
  } else orb.focus.setAttribute('opacity', '0')
  orb.world.setAttribute('opacity', fx(clamp((held === 2 ? lands : 0) * 1.5) * fade))
  orb.world.style.strokeDashoffset = fx(-f.sec * 14)
}
