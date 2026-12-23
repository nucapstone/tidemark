/**
 * The lens slide 7 opens on: Maine's coast about Bar Harbor, one real pass's
 * samples sweeping in line by line, a 5 km ring and the coast cut sorting them
 * into the three classes the key names, and the map outside 10 km closing to a
 * lens. Later beats tilt the lens flat into the sea's surface over the datum
 * chain.
 */
import { type Box, type Point, clamp, distance } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { BY_STATION, type Located } from '../../stage/gauges.ts'
import * as site from '../../stage/site.ts'
import { NARRATED } from '../../1.0/talk/pass.ts'
import { RADIANS, fx, drawn, rise, show } from './motion.ts'
import { fade } from './residual-ink.ts'
import { RECORDED, SAID } from './residual-said.ts'
import { EASE, run } from './timeline.ts'

/**
 * The lens's center and radius on the stage, and the stage's pixels to a
 * kilometer on it.
 */
export const LENS = { cx: 328, cy: 440, km: 24.5, r: 245 } as const

/**
 * How far the lens's samples reach beyond the gauge, and the ring that keeps
 * the near ones, in kilometers.
 */
const RING = 5

/**
 * The share of the way at `u` along CSS's `cubic-bezier(0.32, 0.72, 0, 1)`,
 * which leaves fast and settles long, its curve's parameter found by halving.
 */
export function glide(u: number): number {
  const at = clamp(u)
  if (at === 0 || at === 1) return at
  let [low, high] = [0, 1]
  for (let step = 0; step < 24; step++) {
    const t = (low + high) / 2
    if (0.96 * (1 - t) ** 2 * t + t ** 3 < at) low = t
    else high = t
  }
  return 2.16 * (1 - low) ** 2 * low + 3 * (1 - low) * low ** 2 + low ** 3
}

/**
 * When the samples sweep in at a steady pace, the gauge is ringed and named,
 * and the outside closes. The first `held` lines show from the start, as the
 * camera from the slide before carries them in.
 */
const SWEEP = { from: SAID.thousands - 0.1, held: 30, length: 1.8 } as const
const NAMED = SAID.thousands + 0.54
const CLOSE = { from: SAID.coastline + 0.7, length: 0.9 } as const

/**
 * What the lens's later beats ask of it: the strength of the shore's samples'
 * flash and of the kept samples, and how far it lies flat and where its center
 * rises to.
 */
export interface Tone {
  kept: number
  lift: number
  shore: number
  tilt: number
}

const BAR_HARBOR = BY_STATION.get('NWLON_8413320')!
const FRAME: Box = [0, 0, 1600, 900]
const NAMES = [
  ['BEYOND 5 KM', 'tk-rs-f-quiet'],
  ['BY THE SHORE', 'tk-rs-f-apricot'],
  ['KEPT, AT SEA', 'tk-rs-f-toronto']
] as const

/**
 * Circles of radius `r` at each of `points` as one path, so a line of samples
 * is one element to paint.
 */
const circles = (points: readonly (readonly [number, number])[], r: number): string =>
  points.map(([x, y]) => `M${fx(x - r)} ${fx(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join('')

/**
 * The pass's samples by cross-track line, each as the three classes' points:
 * beyond the ring (the third of every three kept), within it but on or near the
 * shore, and kept.
 */
function lines(): readonly (readonly (readonly [number, number])[][])[] {
  const kept = new Set(NARRATED.selected({ ...NARRATED.defaults, radius: RING * 1000 }).usable)
  const u = LENS.km / 1000
  let far = 0
  const by = new Map<number, [number, number][][]>()
  for (const sample of NARRATED.samples) {
    const at = sample.distance > RING * 1000 ? 0 : kept.has(sample) ? 2 : 1
    if (at === 0 && far++ % 3 !== 2) continue
    if (!by.has(sample.line)) by.set(sample.line, [[], [], []])
    by.get(sample.line)![at]!.push([sample.east * u, -sample.north * u])
  }
  return [...by.entries()].toSorted(([a], [b]) => a - b).map(([, classes]) => classes)
}

/**
 * How many times its size the coast plate fitted by `fit` draws under the lens,
 * whose kilometer runs east along Bar Harbor's parallel, at 111.32 km to a
 * degree of longitude on the equator.
 */
function enlarged(fit: ReturnType<typeof site.fitOf>): number {
  const { latitude, longitude } = BAR_HARBOR
  const east = { latitude, longitude: longitude + 1 / (111.32 * Math.cos(latitude * RADIANS)) }
  return LENS.km / distance(fit.at(BAR_HARBOR), fit.at(east))
}

/**
 * Where `place` stands on the stage under the lens, which holds Bar Harbor at
 * its center.
 */
export function onLens(place: Located): Point {
  const fit = site.recorded.fitOf(FRAME)
  const full = enlarged(fit)
  const [[x, y], [px, py]] = [fit.at(place), fit.at(BAR_HARBOR)]
  return [LENS.cx + full * (x - px), LENS.cy + full * (y - py)]
}

/**
 * The coast plate with Bar Harbor at the lens's center, drawn twice: `around`,
 * the map that fades beyond the lens, and `core`, its copy clipped to the lens.
 * Both lie in the tilt group that lays the whole lens flat, and that in the
 * `data-map` group the transition into the slide moves as its camera.
 */
function plate(sc: Scene) {
  const ch = site.recorded.plate(sc, FRAME, 26, undefined, { land: 'tk-rs-shore', bare: true })
  const [px, py] = ch.local(BAR_HARBOR)
  const full = enlarged(ch.fit)
  ch.world.setAttribute(
    'transform',
    `translate(${fx(LENS.cx - full * px)} ${fx(LENS.cy - full * py)}) scale(${full.toFixed(4)})`
  )
  const map = sc.g({ 'data-map': '' })
  sc.svg.insertBefore(map, sc.svg.firstChild)
  const tilt = sc.g({}, map)
  const lensId = sc.id('lens')
  sc.el('circle', { cx: LENS.cx, cy: LENS.cy, r: LENS.r }, sc.el('clipPath', { id: lensId }, sc.defs))
  const holeId = sc.id('beyond')
  const hole = `M0 0H1600V900H0Z M${LENS.cx - LENS.r + 1} ${LENS.cy}a${LENS.r - 1} ${LENS.r - 1} 0 1 0 ${2 * LENS.r - 2} 0a${LENS.r - 1} ${LENS.r - 1} 0 1 0 ${2 - 2 * LENS.r} 0Z`
  sc.el('path', { 'clip-rule': 'evenodd', d: hole }, sc.el('clipPath', { id: holeId }, sc.defs))
  const around = sc.g({}, tilt)
  around.append(ch.group)
  const core = sc.g({ 'clip-path': `url(#${lensId})` }, tilt)
  core.append(ch.world.cloneNode(true))
  return { around, core, holeId, tilt }
}

/**
 * Leaves the map `outside` of its strength beyond the lens. The map itself
 * fades, with no cover over it, so the ground under the slide shows through.
 */
function close({ around, core, holeId }: ReturnType<typeof plate>, outside: number): void {
  core.setAttribute('display', outside < 1 ? 'inline' : 'none')
  around.setAttribute('display', outside > 0 ? 'inline' : 'none')
  around.setAttribute('opacity', outside.toFixed(2))
  around.setAttribute('clip-path', outside < 1 ? `url(#${holeId})` : 'none')
}

/**
 * The lens's disc: its rim, the pass's samples by cross-track line, the 5 km
 * ring, and the gauge with its name.
 */
function disc(sc: Scene, tilt: Element) {
  const group = sc.g({ transform: `translate(${LENS.cx} ${LENS.cy})` }, sc.g({}, tilt))
  const rim = sc.el('circle', { class: 'tk-rs-rim', r: LENS.r }, group)
  const dots = sc.g({}, group)
  const sweeps = lines().map(classes => {
    const sweep = sc.g({}, dots)
    classes.forEach((points, at) => {
      if (points.length > 0) sc.el('path', { class: `tk-rs-s${at}`, d: circles(points, at === 2 ? 2.6 : 2.2) }, sweep)
    })
    return sweep
  })
  const ring = sc.el('circle', { class: 'tk-rs-ring', pathLength: 1, r: RING * LENS.km }, group)
  const near = RING * LENS.km * Math.SQRT1_2
  const labels = sc.g({}, group)
  const km = sc.text(near + 16, -near - 12, '5 km', 'tk-fig-s tk-halo tk-is-toronto', {}, labels)
  sc.el('circle', { class: 'tk-rs-gauge', r: 9 }, group)
  const name = sc.g({}, labels)
  sc.text(-104, 34, 'BAR', 'tk-label-ink tk-halo', {}, name)
  sc.text(-104, 62, 'HARBOR', 'tk-label-ink tk-halo', {}, name)
  return { dots, group, km, labels, name, ring, rim, sweeps }
}

/**
 * The key under the lens: one entry for each class of sample.
 */
function legend(sc: Scene) {
  const key = sc.g({})
  sc.el('rect', { class: 'tk-card', height: 60, rx: 30, width: 793, x: 64, y: 735 }, key)
  const entries = NAMES.map(([words, cls], at) => {
    const x = 64 + [0, 245, 507][at]!
    const entry = sc.g({}, key)
    const inner = sc.g({}, entry)
    sc.el('circle', { class: cls, cx: x + 36, cy: 765, r: 8 }, inner)
    sc.text(x + 56, 773, words, 'tk-label-ink', {}, inner)
    return { entry, inner }
  })
  return { entries, key }
}

/**
 * How strongly each class of sample shows at `now` with `tone`: the far ones,
 * the shore's, and the kept.
 */
function strengths(now: number, { kept, shore }: Tone): readonly [number, number, number] {
  const far = 1 - 0.85 * run(now, SAID.within, 0.7, glide)
  const by = 1 - 0.85 * run(now, SAID.coastline, 0.7, glide)
  return [far, by + (1 - by) * shore, kept]
}

/**
 * The lens, its parts, and its painter at `now` with `tone`.
 */
export function lens(sc: Scene) {
  const base = plate(sc)
  const field = disc(sc, base.tilt)
  const key = legend(sc)
  return {
    disc: field.group,
    labels: field.labels,
    paint(now: number, tone: Tone): void {
      const { kept, lift, shore, tilt: flat } = tone
      show(field.rim, run(now, NAMED, 0.4))
      const swept = Math.max(SWEEP.held, run(now, SWEEP.from, SWEEP.length, EASE.line) * field.sweeps.length)
      field.sweeps.forEach((sweep, at) => sweep.setAttribute('opacity', at < swept ? '1' : '0'))
      const [far, by] = strengths(now, { kept, lift, shore, tilt: flat })
      ;[far, by, kept].forEach((strength, at) => field.dots.style.setProperty(`--o${at}`, strength.toFixed(2)))
      drawn(field.ring, run(now, SAID.within - 0.2, 0.8, EASE.out))
      rise(field.km, run(now, SAID.five - 0.2, 0.5), 8)
      fade(field.name, run(now, NAMED, 0.47), 8)
      paintKey(key, now, [far, by, kept * (1 - 0.7 * flat)])
      close(base, 1 - clamp(run(now, CLOSE.from, CLOSE.length, glide)))
      base.tilt.setAttribute(
        'transform',
        flat > 0
          ? `translate(0 ${fx((lift - LENS.cy) * flat)}) translate(${LENS.cx} ${LENS.cy}) scale(1 ${(1 - 0.84 * flat).toFixed(4)}) translate(${-LENS.cx} ${-LENS.cy})`
          : ''
      )
      show(field.labels, 1 - run(now, SAID.ellipsoid - 1.5, 0.4) + run(now, RECORDED - 0.3, 0.4))
    }
  }
}

/**
 * The key at `now`: each entry rising as its class is named, dimmed to
 * `strengths` but never below a third.
 */
function paintKey(part: ReturnType<typeof legend>, now: number, held: readonly number[]): void {
  show(part.key, run(now, SAID.within - 0.1, 0.3))
  const shown = [SAID.within + 0.3, SAID.coastline - 0.1, SAID.coastline + 0.4]
  part.entries.forEach(({ entry, inner }, at) => {
    rise(entry, run(now, shown[at]!, 0.5), 8)
    inner.setAttribute('opacity', Math.max(0.3, held[at]!).toFixed(2))
  })
}
