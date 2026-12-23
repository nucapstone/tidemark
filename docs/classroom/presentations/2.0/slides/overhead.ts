/**
 * The window on slide 3's right: a second camera looking down on the pier, close
 * in while the gauge reads and the survey sets, then from orbit as SWOT's
 * swaths pass, and folding on the last beat into the card of the bar.
 */
import { type Point, clamp, cubicInOut, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import * as cutaway from './cutaway.ts'
import * as coast from './measurement-coast.ts'
import * as cues from './measurement-cues.ts'
import * as lengths from './measurement-lengths.ts'
import { LEAD, SAID } from './measurement-said.ts'

/**
 * The window from above, the card it folds into, and the header of both.
 */
const WINDOW = { h: 356, w: 280, x: 1240, y: 196 } as const
const CARD = { h: 232, y: 320 } as const
const HEADER = 62

/**
 * The window's two cameras, close on the pier and wide over the coast, and the
 * second of the recording the pull back from one to the other starts at.
 */
const CAMERA = {
  close: { k: 2.4, x: 4, y: 6 },
  from: SAID.swot - 0.5,
  length: 2.6,
  wide: { k: 0.7, x: 30, y: -50 }
} as const

/**
 * The second of the recording the window folds into the card at, and how long
 * it takes.
 */
const FOLD = { at: SAID.five - 0.7, length: 0.9 } as const

/**
 * The window's center, and the rotation of the satellite's track.
 */
const CENTER = [WINDOW.x + WINDOW.w / 2, WINDOW.y + HEADER + (WINDOW.h - HEADER) / 2] as const
const ROTATION = (-12 * Math.PI) / 180

/**
 * The header band's three titles, one for each camera and one for the card,
 * each rising as the one before it lifts away.
 */
function titles(sc: Scene, band: Element): void {
  const rising = cues.spring(0.18, 0.6)
  const leaving = cues.tween(0.3)
  for (const { from, name, until } of [
    { from: [0, SAID.pier], name: 'FROM THE PIER', until: [2, SAID.swot - 0.3] },
    { from: [2, SAID.swot + 0.2], name: 'FROM ORBIT', until: [4, FOLD.at - 0.1] },
    { from: [4, FOLD.at + 0.7], name: 'THE BAR', until: null }
  ] as const) {
    const part = sc.text(WINDOW.x + 24, WINDOW.y + 42, name, 'tk-label-ink tk-label-wide', {}, band)
    const risen = cues.into(from[0], from[1])
    const left = until ? cues.into(until[0], until[1]) : 0
    sc.tick(s => {
      const up = rising(cues.since(s, from[0]) - risen)
      const gone = until ? leaving(cues.since(s, until[0]) - left) : 0
      part.style.opacity = (clamp(up) * (1 - gone)).toFixed(3)
      part.style.transform = `translateY(${(10 * (1 - up) - 8 * gone).toFixed(2)}px)`
    })
  }
}

/**
 * The window's box: its frame and header band, the band's titles, and the edge
 * over them, growing in together as the pier is named.
 */
function chrome(sc: Scene) {
  const { w, x, y } = WINDOW
  const box = sc.g()
  const frame = sc.el('rect', { class: 'tk-win-frame', height: WINDOW.h, rx: 10, width: w, x, y }, box)
  const band = sc.g({}, box)
  const cap =
    `M${x} ${y + HEADER}V${y + 10}Q${x} ${y} ${x + 10} ${y}` +
    `H${x + w - 10}Q${x + w} ${y} ${x + w} ${y + 10}V${y + HEADER}Z`
  sc.el('path', { class: 'tk-win-band', d: cap }, band)
  sc.el('path', { class: 'tk-win-rule', d: `M${x} ${y + HEADER}H${x + w}` }, band)
  titles(sc, band)
  const edge = sc.el('rect', { class: 'tk-win-edge', height: WINDOW.h, rx: 10, width: w, x, y }, box)
  cues.pop(sc, 0, cues.into(0, SAID.pier - 0.3), box, 0.92, cues.spring(0.25, 0.7))
  cues.cue(sc, 4, cues.into(4, FOLD.at + 0.1), cues.tween(0.45), q => {
    frame.style.fillOpacity = q.toFixed(3)
  })
  return { band, edge, frame }
}

/**
 * The three letters by the gauge's mark, d and z until the pass begins and h
 * once SWOT is named, each popping at the origin of a group that moves it.
 */
function letters(sc: Scene, parent: Element) {
  const marks = { d: sc.g({}, parent), h: sc.g({}, parent), z: sc.g({}, parent) }
  const popping = cues.spring(0.3, 0.52)
  const leaving = cues.tween(0.3)
  const passed = cues.into(2, SAID.swot - 0.2)
  for (const [name, cls, beat, second, gone] of [
    ['d', 'tk-win-letter tk-halo', 0, SAID.distance + 0.8, true],
    ['z', 'tk-win-letter tk-halo', 1, SAID.survey + 0.5, true],
    ['h', 'tk-win-letter tk-halo tk-end', 2, SAID.h + 0.3, false]
  ] as const) {
    const part = cues.centered(lengths.letter(sc, 0, 0, name, cls, marks[name]))
    const delay = cues.into(beat, second)
    sc.tick(s => {
      const q = popping(cues.since(s, beat) - delay)
      const left = gone ? leaving(cues.since(s, 2) - passed) : 0
      part.style.opacity = (clamp(q) * (1 - left)).toFixed(3)
      part.style.transform = `scale(${lerp(0.3, 1, q).toFixed(3)})`
    })
  }
  return marks
}

/**
 * What the window from above draws: the sea with its crests, the shore, the
 * pier and its gauge with pings and the survey's mark, SWOT's swaths with their
 * pixel grid, and the box that holds them.
 */
export function above(sc: Scene) {
  const clipId = sc.id('win')
  const clip = sc.el(
    'rect',
    { height: WINDOW.h, rx: 10, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y },
    sc.el('clipPath', { id: clipId }, sc.defs)
  )
  const shadow = sc.el('rect', {
    class: 'tk-win-shadow',
    height: WINDOW.h,
    rx: 10,
    width: WINDOW.w,
    x: WINDOW.x + 7,
    y: WINDOW.y + 7
  })
  cues.fade(sc, 0, cues.into(0, SAID.pier - 0.1), shadow, cues.tween(0.6))
  const outer = sc.g({ 'clip-path': `url(#${clipId})` })
  const shown = cues.tween(0.7)
  const folded = cues.tween(0.45, u => u * (2 - u))
  const opened = cues.into(0, SAID.pier - 0.15)
  const folds = cues.into(4, FOLD.at)
  sc.tick(s => {
    const opacity = shown(cues.since(s, 0) - opened) * (1 - folded(cues.since(s, 4) - folds))
    outer.style.opacity = opacity.toFixed(3)
  })
  sc.el('rect', { class: 'tk-win-page', height: WINDOW.h, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, outer)
  sc.el('rect', { class: 'tk-win-sea', height: WINDOW.h, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, outer)
  const world = sc.g({}, outer)
  const swell = sc.g({ transform: 'rotate(-24)' }, world)
  const slide = sc.g({}, swell)
  coast.waves(sc, slide)
  sc.el('path', { class: 'tk-land', d: coast.SHORE }, world)
  sc.el('path', { class: 'tk-land', d: coast.ISLAND }, world)
  const reveal = coast.swaths(sc, world)
  const pings = coast.jetty(sc, world)
  coast.survey(sc, world)
  sc.el('rect', { class: 'tk-win-gauge', height: 8.4, rx: 2.6, width: 11, x: -5.5, y: -4.2 }, world)
  sc.el('circle', { class: 'tk-mouth', r: 2.2 }, world)
  const satellite = site.craft(outer, 0.5)
  const marks = letters(sc, outer)
  return { ...chrome(sc), clip, marks, pings, reveal, satellite, shadow, slide, world }
}

export type Overhead = ReturnType<typeof above>

/**
 * The card the window folds into: z ± 5 cm with no crew, and the lead that
 * ends on it from the survey's band.
 */
export function card(sc: Scene): void {
  const x = WINDOW.x
  const y = CARD.y
  const { dim, sensor } = cutaway.G
  const at = { x: dim.z - 20, y: sensor.y - 12 }
  const band = sc.el('rect', { class: 'tk-band-z', height: 24, rx: 4, width: 40, ...at })
  cues.centered(band)
  const framing = cues.spring(0.3, 0.52)
  const framed = cues.into(4, SAID.five - 0.2)
  const barred = cues.into(4, SAID.bar)
  sc.tick(s => {
    const t = cues.since(s, 4)
    const q = framing(t - framed)
    band.style.opacity = clamp(q).toFixed(3)
    band.style.transform = `scale(${(lerp(0.1, 1, q) * (1 + 0.3 * cues.hop(0.8)(t - barred))).toFixed(3)})`
  })
  const fig = sc.text(x + 24, y + 138, '', 'tk-fig-m tk-win-fig')
  sc.el('tspan', { class: 'tk-math-l tk-letter-z', text: 'z' }, fig)
  sc.el('tspan', { text: ' ± 5 cm' }, fig)
  cues.rise(sc, 4, cues.into(4, SAID.five), fig)
  cues.rise(sc, 4, cues.into(4, SAID.our - 0.2), sc.text(x + 24, y + 196, 'with no crew', 'tk-note'))
  const lead = sc.el('path', {
    class: 'tk-line tk-line-lead',
    d: `M${dim.z + 22} ${sensor.y}H${x - 44}V${y + 30}H${x - lengths.HEAD.length * 0.7}`
  })
  cues.fade(sc, 4, cues.into(4, SAID.within + 0.3), lead, cues.tween(0.5))
  const tip = sc.el('path', { class: 'tk-ink-fill', d: lengths.barb(x, y + 30, -lengths.HEAD.length) })
  cues.pop(sc, 4, cues.into(4, SAID.within + 0.7), tip)
}

/**
 * The window folded into the card as far as the last beat has brought it:
 * shorter, and its band moved up with it.
 */
export function foldWindow(win: Overhead, s: Scene): void {
  const fold = cubicInOut((cues.since(s, 4) - cues.into(4, FOLD.at)) / FOLD.length)
  const y = lerp(WINDOW.y, CARD.y, fold)
  const h = lerp(WINDOW.h, CARD.h, fold)
  for (const part of [win.frame, win.clip, win.edge]) {
    part.setAttribute('y', y.toFixed(2))
    part.setAttribute('height', h.toFixed(2))
  }
  win.shadow.setAttribute('y', (y + 7).toFixed(2))
  win.shadow.setAttribute('height', h.toFixed(2))
  win.band.setAttribute('transform', `translate(0 ${(y - WINDOW.y).toFixed(2)})`)
}

/**
 * Where the cameras' view of the world stands `zoom` of the way from the close
 * one to the wide: its scale and the point at the window's center.
 */
function camera(zoom: number): { k: number; ox: number; oy: number } {
  return {
    k: Math.exp(lerp(Math.log(CAMERA.close.k), Math.log(CAMERA.wide.k), zoom)),
    ox: lerp(CAMERA.close.x, CAMERA.wide.x, zoom),
    oy: lerp(CAMERA.close.y, CAMERA.wide.y, zoom)
  }
}

/**
 * The window's view of the world at `s`'s time: the camera easing out from the
 * pier, the sea sliding, the pings going out once the gauge points down, the
 * satellite crossing at `track` along its pass as far as it is `shown`, and
 * each letter set by the gauge.
 */
export function lookDown(win: Overhead, s: Scene, shown: number, track: number): void {
  const sec = cutaway.tideTime(s)
  const pulled = cues.since(s, 2) - cues.into(2, CAMERA.from)
  const { k, ox, oy } = camera(cubicInOut(pulled / CAMERA.length))
  const toScreen = (px: number, py: number): Point => [CENTER[0] + k * (px - ox), CENTER[1] + k * (py - oy)]
  win.world.setAttribute(
    'transform',
    `translate(${(CENTER[0] - k * ox).toFixed(2)} ${(CENTER[1] - k * oy).toFixed(2)}) scale(${k.toFixed(4)})`
  )
  win.slide.setAttribute('transform', `translate(${(sec * 14).toFixed(2)} 0)`)
  // The first ping leaves on "down", by the water's clock on the recorded talk.
  const elapsed = cues.recorded(s) ? cues.running(s) - LEAD : cues.since(s, 0)
  const pinging = elapsed - cues.into(0, SAID.down)
  win.pings.forEach((ping, index) => {
    if (pinging < 0 || cutaway.held(s)) {
      ping.setAttribute('r', '0')
      return
    }
    const q = (pinging / 1.6 + index / 3) % 1
    ping.setAttribute('r', (4 + 30 * q).toFixed(2))
    ping.style.strokeOpacity = (1 - q).toFixed(2)
  })
  win.reveal.setAttribute('width', Math.max(0, track + 1700).toFixed(1))
  const [px, py] = toScreen(
    track * Math.cos(ROTATION) + 120 * Math.sin(ROTATION),
    track * Math.sin(ROTATION) - 120 * Math.cos(ROTATION)
  )
  win.satellite.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(-12)`)
  win.satellite.style.opacity = shown.toFixed(3)
  const [gx, gy] = toScreen(0, 0)
  for (const [part, dx, dy] of [
    [win.marks.d, 26, -22],
    [win.marks.z, 26, 52],
    [win.marks.h, 60, -24]
  ] as const) {
    part.setAttribute('transform', `translate(${(gx + dx).toFixed(1)} ${(gy + dy).toFixed(1)})`)
  }
}
