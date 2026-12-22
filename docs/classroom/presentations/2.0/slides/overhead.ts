/**
 * The window on slide 3's right: a second camera looking down on the pier, close
 * in while the gauge reads and the survey sets, then from orbit as SWOT's
 * swaths pass, and folding on the last beat into the card of the bar.
 */
import { type Point, clamp, cubicInOut, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { seeded } from '../../stage/random.ts'
import * as site from '../../stage/site.ts'
import * as cutaway from './cutaway.ts'

/**
 * The window from above, the card it folds into, and the header of both.
 */
const WINDOW = { h: 356, w: 280, x: 1240, y: 196 } as const
const CARD = { h: 232, y: 320 } as const
const HEADER = 62
/**
 * The window's two cameras, close on the pier and wide over the coast, and
 * when the pull back from one to the other starts in the third beat.
 */
const CAMERA = {
  close: { k: 2.4, x: 4, y: 6 },
  from: -0.5,
  length: 2.6,
  wide: { k: 0.7, x: 30, y: -50 }
} as const
/**
 * When the window folds into the card in the last beat, and how long it takes.
 */
const FOLD = { at: 1.86, length: 0.9 } as const
/**
 * The shore the window looks down on, and the island off it, as paths.
 */
const SHORE =
  'M-2400 -1200L-90 -1200C-70 -900 -160 -760 -110 -600C-70 -470 -150 -330 -90 -220' +
  'C-60 -150 -60 -80 -48 -50L-48 50C-70 130 -200 170 -230 260C-260 360 -160 460 -200 600' +
  'C-230 760 -120 900 -150 1200L-2400 1200Z'
const ISLAND = 'M220 -420C280 -470 380 -450 400 -390C420 -330 330 -300 270 -320C210 -340 180 -380 220 -420Z'
/**
 * The window's center, and the rotation of the satellite's track.
 */
const CENTER = [WINDOW.x + WINDOW.w / 2, WINDOW.y + HEADER + (WINDOW.h - HEADER) / 2] as const
const ROTATION = (-12 * Math.PI) / 180

/**
 * The sea's crests, thin and thick, and the flecks on it, drawn into `slide`.
 */
function waves(sc: Scene, slide: Element): void {
  const random = seeded(17)
  let thin = ''
  let thick = ''
  for (let n = -26; n <= 26; n++) {
    let d = ''
    for (let v = -1300; v <= 1300; v += 26) {
      const x = n * 64 + 7 * Math.sin(v / 55 + n * 1.7) + 3 * Math.sin(v / 19 + n)
      d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${v}`
    }
    if (n % 3) thin += d
    else thick += d
  }
  sc.el('path', { class: 'tk-crest', d: thin }, slide)
  sc.el('path', { class: 'tk-crest tk-crest-thick', d: thick }, slide)
  let flecks = ''
  for (let i = 0; i < 70; i++) {
    const [x, y] = [-1200 + random() * 2400, -1200 + random() * 2400]
    flecks += `M${x.toFixed(0)} ${y.toFixed(0)}v${(6 + random() * 8).toFixed(0)}`
  }
  sc.el('path', { class: 'tk-fleck', d: flecks }, slide)
}

/**
 * SWOT's two swaths with their pixel grid and nadir line, revealed along the
 * satellite's track by a clip whose width the pass moves, and the pixel over
 * the gauge, which lights as the pass crosses and swells as the equation
 * closes.
 */
function swaths(sc: Scene, world: Element): SVGElement {
  const group = sc.g({ transform: 'rotate(-12)' }, world)
  const revealId = sc.id('reveal')
  const reveal = sc.el(
    'rect',
    { height: 1000, width: 0, x: -1700, y: -500 },
    sc.el('clipPath', { id: revealId }, sc.defs)
  )
  const swept = sc.g({ 'clip-path': `url(#${revealId})` }, group)
  let cells = ''
  for (const [y0, y1] of [
    [-380, -140],
    [-100, 140]
  ] as const) {
    sc.el('rect', { class: 'tk-swath', height: y1 - y0, width: 3400, x: -1700, y: y0 }, swept)
    for (let x = -1700; x <= 1700; x += 40) cells += `M${x + 20} ${y0}V${y1}`
    for (let y = y0; y <= y1; y += 40) cells += `M-1700 ${y}H1700`
  }
  sc.el('path', { class: 'tk-cells', d: cells }, swept)
  sc.el('path', { class: 'tk-nadir', d: 'M-1700 -120H1700' }, swept)
  const square = sc.el('rect', { class: 'tk-pixel', height: 40, width: 40, x: -20, y: -20 }, group)
  const pixel = cutaway.centered(square)
  const lit = cutaway.spring(0.35, 0.7)
  sc.tick(s => {
    const t = cutaway.since(s, 3)
    const q = lit(t - 0.56)
    pixel.style.opacity = clamp(q).toFixed(3)
    const swell = 1 + 0.35 * cutaway.hop(0.7)(t - 5.28)
    pixel.style.transform = `scale(${(lerp(1.8, 1, q) * swell).toFixed(3)})`
  })
  return reveal
}

/**
 * The pier and its gauge from above, with the gauge's pings.
 */
function jetty(sc: Scene, world: Element): SVGElement[] {
  sc.el('rect', { class: 'tk-planks', height: 88, rx: 1, width: 34, x: -48, y: -44 }, world)
  let planks = ''
  for (let y = -40; y <= 40; y += 5) planks += `M-48 ${y}H-14`
  sc.el('path', { class: 'tk-seams', d: planks }, world)
  for (const [cx, cy] of [
    [-14, -40],
    [-14, 40],
    [-48, -40],
    [-48, 40]
  ] as const)
    sc.el('circle', { class: 'tk-post', cx, cy, r: 3 }, world)
  sc.el('rect', { class: 'tk-ink-fill', height: 2.6, width: 12, x: -14, y: -1.3 }, world)
  return [0, 1, 2].map(() => sc.el('circle', { class: 'tk-win-ping', r: 0 }, world))
}

/**
 * The header band's three titles, one for each camera and one for the card,
 * each rising as the one before it lifts away.
 */
function titles(sc: Scene, band: Element): void {
  const rising = cutaway.spring(0.18, 0.6)
  const leaving = cutaway.tween(0.3)
  for (const { from, name, until } of [
    { from: [0, 1.96], name: 'FROM THE PIER', until: [2, -0.3] },
    { from: [2, 0.2], name: 'FROM ORBIT', until: [4, 1.76] },
    { from: [4, 2.56], name: 'THE BAR', until: null }
  ] as const) {
    const part = sc.text(WINDOW.x + 24, WINDOW.y + 42, name, 'tk-label-ink tk-label-wide', {}, band)
    sc.tick(s => {
      const up = rising(cutaway.since(s, from[0]) - from[1])
      const gone = until ? leaving(cutaway.since(s, until[0]) - until[1]) : 0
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
  cutaway.pop(sc, 0, 1.66, box, 0.92, cutaway.spring(0.25, 0.7))
  cutaway.cue(sc, 4, FOLD.at + 0.1, cutaway.tween(0.45), q => {
    frame.style.fillOpacity = q.toFixed(3)
  })
  return { band, edge, frame }
}

/**
 * The three letters by the gauge's mark, d and z until the pass begins and h
 * once SWOT is named.
 */
function letters(sc: Scene, parent: Element) {
  const marks = {
    d: cutaway.letter(sc, 0, 0, 'd', 'tk-win-letter tk-halo', parent),
    h: cutaway.letter(sc, 0, 0, 'h', 'tk-win-letter tk-halo tk-end', parent),
    z: cutaway.letter(sc, 0, 0, 'z', 'tk-win-letter tk-halo', parent)
  }
  const popping = cutaway.spring(0.3, 0.52)
  const leaving = cutaway.tween(0.3)
  for (const [part, beat, delay, gone] of [
    [marks.d, 0, 5.36, true],
    [marks.z, 1, 5.5, true],
    [marks.h, 2, 2.76, false]
  ] as const) {
    cutaway.centered(part)
    sc.tick(s => {
      const q = popping(cutaway.since(s, beat) - delay)
      const left = gone ? leaving(cutaway.since(s, 2) + 0.2) : 0
      part.style.opacity = (clamp(q) * (1 - left)).toFixed(3)
      part.style.transform = `scale(${lerp(0.3, 1, q).toFixed(3)})`
    })
  }
  return marks
}

/**
 * The survey's mark, closing in on the gauge as the survey is named.
 */
function survey(sc: Scene, world: Element): void {
  const mark = sc.el('circle', { class: 'tk-win-mark', r: 11 }, world)
  cutaway.pop(sc, 1, 4.9, mark, 2.6, cutaway.spring(0.3, 0.9))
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
  cutaway.fade(sc, 0, 1.86, shadow, cutaway.tween(0.6))
  const outer = sc.g({ 'clip-path': `url(#${clipId})` })
  const shown = cutaway.tween(0.7)
  const folded = cutaway.tween(0.45, u => u * (2 - u))
  sc.tick(s => {
    const opacity = shown(cutaway.since(s, 0) - 1.81) * (1 - folded(cutaway.since(s, 4) - FOLD.at))
    outer.style.opacity = opacity.toFixed(3)
  })
  sc.el('rect', { class: 'tk-win-page', height: WINDOW.h, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, outer)
  sc.el('rect', { class: 'tk-win-sea', height: WINDOW.h, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, outer)
  const world = sc.g({}, outer)
  const swell = sc.g({ transform: 'rotate(-24)' }, world)
  const slide = sc.g({}, swell)
  waves(sc, slide)
  sc.el('path', { class: 'tk-land', d: SHORE }, world)
  sc.el('path', { class: 'tk-land', d: ISLAND }, world)
  const reveal = swaths(sc, world)
  const pings = jetty(sc, world)
  survey(sc, world)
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
  cutaway.centered(band)
  const framing = cutaway.spring(0.3, 0.52)
  sc.tick(s => {
    const t = cutaway.since(s, 4)
    const q = framing(t - 2.36)
    band.style.opacity = clamp(q).toFixed(3)
    band.style.transform = `scale(${(lerp(0.1, 1, q) * (1 + 0.3 * cutaway.hop(0.8)(t - 4.34))).toFixed(3)})`
  })
  const fig = sc.text(x + 24, y + 138, '', 'tk-fig-m tk-win-fig')
  sc.el('tspan', { class: 'tk-math-l tk-letter-z', text: 'z' }, fig)
  sc.el('tspan', { text: ' ± 5 cm' }, fig)
  cutaway.rise(sc, 4, 2.56, fig)
  cutaway.rise(sc, 4, 3.98, sc.text(x + 24, y + 196, 'with no crew', 'tk-note'))
  const lead = sc.el('path', {
    class: 'tk-line tk-line-lead',
    d: `M${dim.z + 22} ${sensor.y}H${x - 44}V${y + 30}H${x - cutaway.HEAD.length * 0.7}`
  })
  cutaway.fade(sc, 4, 2.54, lead, cutaway.tween(0.5))
  const tip = sc.el('path', { class: 'tk-ink-fill', d: cutaway.barb(x, y + 30, -cutaway.HEAD.length) })
  cutaway.pop(sc, 4, 2.94, tip)
}

/**
 * The window folded into the card as far as the last beat has brought it:
 * shorter, and its band moved up with it.
 */
export function foldWindow(win: Overhead, s: Scene): void {
  const fold = cubicInOut((cutaway.since(s, 4) - FOLD.at) / FOLD.length)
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
  const sec = s.seconds()
  const { k, ox, oy } = camera(cubicInOut((cutaway.since(s, 2) - CAMERA.from) / CAMERA.length))
  const toScreen = (px: number, py: number): Point => [CENTER[0] + k * (px - ox), CENTER[1] + k * (py - oy)]
  win.world.setAttribute(
    'transform',
    `translate(${(CENTER[0] - k * ox).toFixed(2)} ${(CENTER[1] - k * oy).toFixed(2)}) scale(${k.toFixed(4)})`
  )
  win.slide.setAttribute('transform', `translate(${(sec * 14).toFixed(2)} 0)`)
  const pinging = cutaway.since(s, 0) - 2.42
  win.pings.forEach((ping, index) => {
    if (pinging < 0) {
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
    part.setAttribute('x', (gx + dx).toFixed(1))
    part.setAttribute('y', (gy + dy).toFixed(1))
  }
}
