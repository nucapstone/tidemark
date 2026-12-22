/**
 * The window on slide 3's right: a second camera looking down on the pier, close
 * in while the gauge reads and the survey sets, then from orbit as SWOT's
 * swaths pass, and folding on the last beat into the card of the bar.
 */
import { type Point, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { seeded } from '../../stage/random.ts'
import * as site from '../../stage/site.ts'
import { G, HEAD, ease, letter } from './cutaway.ts'

/**
 * The window from above, the card it folds into, and the header of both.
 */
const WINDOW = { h: 356, w: 280, x: 1240, y: 196 } as const
const CARD = { h: 232, y: 320 } as const
const HEADER = 62
/**
 * The window's two cameras: close on the pier and wide over the coast.
 */
const CAMERA = { close: { k: 2.4, x: 4, y: 6 }, wide: { k: 0.7, x: 30, y: -50 } } as const
/**
 * The shore the window looks down on, as a path.
 */
const SHORE =
  'M-2400 -1200L-90 -1200C-70 -900 -160 -760 -110 -600C-70 -470 -150 -330 -90 -220C-60 -150 -60 -80 -48 -50L-48 50C-70 130 -200 170 -230 260C-260 360 -160 460 -200 600C-230 760 -120 900 -150 1200L-2400 1200Z'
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
    for (let v = -1300; v <= 1300; v += 26)
      d += `${d ? 'L' : 'M'}${(n * 64 + 7 * Math.sin(v / 55 + n * 1.7) + 3 * Math.sin(v / 19 + n)).toFixed(1)} ${v}`
    if (n % 3) thin += d
    else thick += d
  }
  sc.el('path', { class: 'tk-crest', d: thin }, slide)
  sc.el('path', { class: 'tk-crest tk-crest-thick', d: thick }, slide)
  let flecks = ''
  for (let i = 0; i < 70; i++)
    flecks += `M${(-1200 + random() * 2400).toFixed(0)} ${(-1200 + random() * 2400).toFixed(0)}v${(6 + random() * 8).toFixed(0)}`
  sc.el('path', { class: 'tk-fleck', d: flecks }, slide)
}

/**
 * SWOT's two swaths with their pixel grid, revealed along the satellite's
 * track by a clip whose width the pass moves, and the pixel over the gauge.
 */
function swaths(sc: Scene, world: Element): { pixel: SVGElement; reveal: SVGElement } {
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
  const pixel = sc.at(3, sc.el('rect', { class: 'tk-pixel', height: 40, width: 40, x: -20, y: -20 }, group), 'grow')
  return { pixel, reveal }
}

/**
 * The window's box: its frame and header band, the band's three titles each
 * standing for its camera, and the edge over them.
 */
function chrome(sc: Scene) {
  const { w, x, y } = { w: WINDOW.w, x: WINDOW.x, y: WINDOW.y }
  const box = sc.at(0, sc.g(), 'grow')
  const frame = sc.el(
    'rect',
    { class: 'tk-win-frame', height: WINDOW.h, rx: 10, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y },
    box
  )
  const band = sc.g({}, box)
  sc.el(
    'path',
    {
      class: 'tk-win-band',
      d: `M${x} ${y + HEADER}V${y + 10}Q${x} ${y} ${x + 10} ${y}H${x + w - 10}Q${x + w} ${y} ${x + w} ${y + 10}V${y + HEADER}Z`
    },
    band
  )
  for (const [name, from, until] of [
    ['FROM THE PIER', 0, 2],
    ['FROM ORBIT', 2, 4],
    ['THE BAR', 4, 5]
  ] as const) {
    const part = sc.at(from, sc.text(x + 24, y + 42, name, 'tk-label-ink tk-label-wide', {}, band), 'rise')
    if (until < 5) sc.until(until, part)
  }
  const edge = sc.el('rect', { class: 'tk-win-edge', height: WINDOW.h, rx: 10, width: WINDOW.w, x, y }, box)
  return { band, edge, frame }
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
  const shadow = sc.at(
    0,
    sc.el('rect', {
      class: 'tk-win-shadow',
      height: WINDOW.h,
      rx: 10,
      width: WINDOW.w,
      x: WINDOW.x + 7,
      y: WINDOW.y + 7
    }),
    'fade'
  )
  const outer = sc.until(4, sc.at(0, sc.g({ 'clip-path': `url(#${clipId})` }), 'fade'))
  sc.el('rect', { class: 'tk-win-page', height: WINDOW.h, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, outer)
  sc.el('rect', { class: 'tk-win-sea', height: WINDOW.h, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, outer)
  const world = sc.g({}, outer)
  const swell = sc.g({ transform: 'rotate(-24)' }, world)
  const slide = sc.g({}, swell)
  waves(sc, slide)
  sc.el('path', { class: 'tk-land', d: SHORE }, world)
  const { pixel, reveal } = swaths(sc, world)
  sc.el('rect', { class: 'tk-planks', height: 88, rx: 1, width: 34, x: -48, y: -44 }, world)
  sc.el('rect', { class: 'tk-ink-fill', height: 2.6, width: 12, x: -14, y: -1.3 }, world)
  const pings = [0, 1, 2].map(() => sc.el('circle', { class: 'tk-win-ping', r: 0 }, world))
  const mark = sc.at(1, sc.el('circle', { class: 'tk-win-mark', r: 11 }, world), 'grow')
  sc.el('rect', { class: 'tk-gauge', height: 8.4, rx: 2.6, width: 11, x: -5.5, y: -4.2 }, world)
  const satellite = site.craft(outer, 0.5)
  const marks = {
    d: letter(sc, 0, 0, 'd', 'tk-win-letter tk-halo', outer),
    h: letter(sc, 0, 0, 'h', 'tk-win-letter tk-halo tk-end', outer),
    z: letter(sc, 0, 0, 'z', 'tk-win-letter tk-halo', outer)
  }
  sc.until(2, sc.at(0, marks.d, 'grow'))
  sc.at(1, marks.z, 'grow')
  sc.at(2, marks.h, 'grow')
  return { ...chrome(sc), clip, mark, outer, pings, pixel, reveal, satellite, shadow, slide, swell, world, marks }
}

export type Overhead = ReturnType<typeof above>

/**
 * The card the window folds into: z ± 5 cm with no crew, and the lead that
 * ends on it from the survey's band.
 */
export function card(sc: Scene): void {
  const x = WINDOW.x
  const y = CARD.y
  sc.at(
    4,
    sc.el('rect', { class: 'tk-band-z', height: 24, rx: 4, width: 40, x: G.dim.z - 20, y: G.sensor.y - 12 }),
    'grow'
  )
  const fig = sc.at(4, sc.text(x + 24, y + 138, '', 'tk-fig-m tk-win-fig'), 'rise')
  sc.el('tspan', { class: 'tk-math-l tk-letter-z', text: 'z' }, fig)
  sc.el('tspan', { text: ' ± 5 cm' }, fig)
  sc.at(4, sc.text(x + 24, y + 196, 'with no crew', 'tk-note'), 'rise')
  sc.at(
    4,
    sc.el('path', {
      class: 'tk-line tk-line-lead',
      d: `M${G.dim.z + 22} ${G.sensor.y}H${x - 44}V${y + 30}H${x - HEAD.length}`
    }),
    'draw'
  )
  sc.at(
    4,
    sc.el('path', {
      class: 'tk-ink-fill',
      d: `M${x} ${y + 30}L${x - HEAD.length} ${y + 30 - HEAD.width}V${y + 30 + HEAD.width}Z`
    }),
    'fade'
  )
}

/**
 * The window folded `fold` of the way into the card: shorter, its frame
 * filling, and its band moved up with it. Returns `fold`.
 */
export function foldWindow(win: Overhead, s: Scene): number {
  const fold = ease(s.p(4, 0.9, 0.2, v => v))
  const y = lerp(WINDOW.y, CARD.y, fold)
  const h = lerp(WINDOW.h, CARD.h, fold)
  for (const part of [win.frame, win.clip, win.edge]) {
    part.setAttribute('y', y.toFixed(2))
    part.setAttribute('height', h.toFixed(2))
  }
  win.frame.style.fillOpacity = fold.toFixed(3)
  win.shadow.setAttribute('y', (y + 7).toFixed(2))
  win.shadow.setAttribute('height', h.toFixed(2))
  win.band.setAttribute('transform', `translate(0 ${(y - WINDOW.y).toFixed(2)})`)
  return fold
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
 * The window's view of the world at `sec` seconds: the camera easing out from
 * the pier, the sea sliding, the pings and the survey's mark turning, the
 * satellite crossing at `track` along its pass, and each letter set by the
 * gauge's mark.
 */
export function lookDown(win: Overhead, s: Scene, track: number, shown: number): void {
  const sec = s.seconds()
  const { k, ox, oy } = camera(ease(s.p(2, 2.6, 0, v => v)))
  const toScreen = (px: number, py: number): Point => [CENTER[0] + k * (px - ox), CENTER[1] + k * (py - oy)]
  win.world.setAttribute(
    'transform',
    `translate(${(CENTER[0] - k * ox).toFixed(2)} ${(CENTER[1] - k * oy).toFixed(2)}) scale(${k.toFixed(4)})`
  )
  win.slide.setAttribute('transform', `translate(${(sec * 14).toFixed(2)} 0)`)
  win.pings.forEach((ping, index) => {
    const q = s.p(0, 1, 1.5, clamp) > 0 ? (sec / 1.6 + index / 3) % 1 : 1
    ping.setAttribute('r', (4 + 30 * q).toFixed(2))
    ping.style.strokeOpacity = (1 - q).toFixed(2)
  })
  win.mark.setAttribute('transform', `rotate(${(sec * 20).toFixed(1)})`)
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
