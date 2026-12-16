/**
 * Slide 4, what others measured: a globe forming under SWOT's orbit, turning
 * in on each study's place in turn, with a ledger of the four studies beside
 * it. As each turn lands, the study's instrument lifts off the globe, arcs
 * over to its ledger entry, and sets down as the entry's own glyph, where the
 * entry opens on its figure and the plot of what the study found. The last
 * turn lands on Maine, where SWOT crosses over a new gauge.
 */
import { type Point, clamp, cubicOut, lerp, smoothstep } from '@tidemark/kit/drawing'

import type { Scene, Slide } from '../../beats/scene.ts'
import { seeded }            from '../../stage/random.ts'
import * as site             from '../../stage/site.ts'
import { heading }           from '../../stage/type.ts'
import land                  from './land.json' with { type: 'json' }

/**
 * A study's instrument: a buoy, a station, a tide staff, or the new gauge.
 */
type Glyph = 'buoy' | 'pier' | 'staff' | 'station'

/**
 * A pose of the globe: the longitude and latitude at its center and its zoom.
 */
interface View {
  lat : number
  lon : number
  z   : number
}

/**
 * The seconds after a beat begins at which each spoken moment of the slide
 * falls, by the beat it falls in.
 */
const MOMENTS = {
  alt     : [3, 6], buoys: [1, 3.6], bass: [1, 0], checked: [0, 0.8], coast: [2, 4], fan: [2, 0.3],
  gap     : [4, 11], hay: [1, 2.4], jumps: [3, 11], konst: [2, 9], level: [4, 5], low: [1, 6.5],
  neu     : [4, 3], noaa: [2, 3], none: [4, 0], ray: [3, 0.5], scratch: [4, 8], spread: [1, 9.5]
} as const
/**
 * How long each turn of the globe takes, and the view each beat's turn lands
 * on.
 */
const TURN = 2.2
const VIEWS: readonly View[] = [
  { lat: 18, lon: -20, z: 1 },
  { lat: -39, lon: 146.2, z: 3 },
  { lat: 37.5, lon: -74, z: 2.2 },
  { lat: 26, lon: -42, z: 1 },
  { lat: 42.5, lon: -69.5, z: 2.4 }
]
/**
 * The globe's center and radius, SWOT's inclination and the orbit's height in
 * the globe's radii.
 */
const GLOBE = { cx: 500, cy: 512, r: 300 } as const
const INCLINATION = 77.6 * Math.PI / 180
const ALTITUDE    = 1.1
/**
 * The ledger's left, width, and top, and the height of an entry shut, open, and
 * the gap between, and the margin round an open entry's ink.
 */
const LEDGER = { gap: 10, margin: 28, open: 196, row: 52, top: 208, width: 640, x: 880 } as const
/**
 * Where the instrument lands in an entry's header.
 */
const HEADER = { x: LEDGER.x + 40, y: 38 } as const
/**
 * The studies' sites: Hay's four buoys in Bass Strait, Fan's eleven NOAA
 * stations on the East Coast, the gauges Ray checked on both shores of the
 * Atlantic and beyond, and Maine's new gauge, each as longitude and latitude.
 */
const HAY: readonly Point[] = [[144.7, -39.1], [146, -39.5], [147.3, -39.2], [146.5, -40.3]]
const FAN: readonly Point[] = [
  [-67, 44.9], [-70.25, 43.66], [-71.05, 42.35], [-71.33, 41.5], [-74.01, 40.7], [-74.42, 39.36],
  [-75.12, 38.78], [-76.33, 36.95], [-77.95, 34.23], [-79.92, 32.78], [-81.47, 30.67]
]
const RAY: readonly Point[] = [
  [-157.9, 21.3], [-122.5, 37.8], [-122.3, 47.6], [-94.8, 29.3], [-81.8, 24.55], [-4.5, 48.4], [-5.5, 50.1],
  [18, 59.3], [-16.9, 28.5], [18.4, -33.9], [-71.6, -33], [-38.5, -12.9], [-61.5, 10.6], [-8.6, 41.1],
  [-52.7, 47.6], [-64.8, 32.4]
]
const MAINE: Point = [-69.1, 44.1]
/**
 * The place each study's focus ring rings, and its radius, the Atlantic's
 * study ringing the whole globe instead.
 */
const FOCUS = [{ at: [146, -39.6], r: 62 }, { at: [-74.3, 37.8], r: 110 }, null, { at: MAINE, r: 44 }] as const
/**
 * The pass of each view: the moment it crosses its place, the place, and the
 * pace along the orbit in radians a second.
 */
const PASSES = [
  { at: [-28, 8], pace: 0.32, when: 'checked' },
  { at: [146, -39.6], pace: 0.1, when: 'buoys' },
  { at: [-74.3, 37.8], pace: 0.13, when: 'coast' },
  { at: [-42, 26], pace: 0.28, when: 'alt' },
  { at: MAINE, pace: 0.12, when: 'level' }
] as const
/**
 * Each study's ledger entry: who and when, the figure and the note it opens
 * on and the moments they are spoken, and the plot beside them.
 */
const STUDIES = [
  { fig: 'About 1 cm', figAt: 'low', glyph: 'buoy', note: 'on average; 3.3 cm spread', noteAt: 'spread', plot: 'hay', who: 'HAY ET AL. · 2025' },
  { fig: 'A constant', figAt: 'konst', glyph: 'station', note: 'of its own, per gauge', noteAt: 'konst', plot: 'fan', who: 'FAN ET AL. · 2026' },
  { fig: '1 cm to 1 dm', figAt: 'jumps', glyph: 'staff', note: 'steps in reference levels', noteAt: 'jumps', plot: 'ray', who: 'RAY ET AL. · 2023' },
  { fig: 'From orbit', figAt: 'scratch', glyph: 'pier', note: 'the gap we set out to fill', noteAt: 'gap', plot: 'ours', who: 'OURS · 2026' }
] as const
/**
 * The moment each entry opens as, and where each instrument lifts off the
 * globe.
 */
const OPENS  = ['bass', 'fan', 'ray', 'none'] as const
const LIFTS: readonly Point[] = [[146, -39.6], [-74.3, 37.8], RAY[8]!, MAINE]
/**
 * The glyphs' outlines, centered on the origin and about 22 units tall.
 */
const SHAPES: Record<Glyph, string> = {
  buoy    : 'M-10 0H-2V-11H2V0H10Q9 10 0 10Q-9 10 -10 0Z',
  pier    : 'M-11 -24H11Q17 -24 17 -18V-11Q17 -5 11 -5H7L13 6Q0 9.5 -13 6L-7 -5H-11Q-17 -5 -17 -11V-18Q-17 -24 -11 -24Z',
  staff   : 'M-5 -11H1V-6H6V-2H1V2H6V6H1V11H-5Z',
  station : 'M-8 10V-2L0 -10L8 -2V10Z'
}

const RADIANS = Math.PI / 180
const fx      = (value: number): string => value.toFixed(1)
const settle  = (share: number): number => smoothstep(share) ** 1
const rest    = (share: number): number => share * share * share * (share * (6 * share - 15) + 10)
/**
 * How far a motion `seconds` into itself has come over `length`, eased in and
 * out where `inOut` holds, else out.
 */
const prog = (seconds: number, length: number, inOut = false): number => {
  const share = clamp(seconds / length)
  return inOut ? rest(share) : cubicOut(share)
}

/**
 * The land's rings in longitude and latitude, decoded from the fifths of a
 * degree the data holds, each step from the point before it.
 */
const RINGS: readonly (readonly Point[])[] = land.map(ring => {
  let x = 0
  let y = 0
  return ring.split(' ').map((step, index) => {
    const [dx, dy] = step.split(',').map(Number) as [number, number]
    x = index ? x + dx : dx
    y = index ? y + dy : dy
    return [x / 5, y / 5] as const
  })
})

/**
 * The orthographic view centered on `lon0` and `lat0`: a point's place on the
 * unit sphere across, up, and toward the viewer.
 */
function toView(lon0: number, lat0: number): (lon: number, lat: number) => readonly [number, number, number] {
  const s0 = Math.sin(lat0 * RADIANS)
  const c0 = Math.cos(lat0 * RADIANS)
  return (lon, lat) => {
    const f = lat * RADIANS
    const l = (lon - lon0) * RADIANS
    return [Math.cos(f) * Math.sin(l), c0 * Math.sin(f) - s0 * Math.cos(f) * Math.cos(l), s0 * Math.sin(f) + c0 * Math.cos(f) * Math.cos(l)]
  }
}

/**
 * The globe's projection on the screen at radius `radius`, a point past the
 * limb pressed onto it, which clips a filled outline.
 */
function globe(view: View, radius: number): (lon: number, lat: number) => readonly [number, number, number] {
  const look = toView(view.lon, view.lat)
  return (lon, lat) => {
    const [x, y, z] = look(lon, lat)
    if (z >= 0) return [GLOBE.cx + radius * x, GLOBE.cy - radius * y, z]
    const edge = Math.hypot(x, y) || 1
    return [GLOBE.cx + radius * x / edge, GLOBE.cy - radius * y / edge, z]
  }
}

/**
 * The point under SWOT at argument `u` on the orbit whose ascending node is at
 * longitude `node`.
 */
function sub(node: number, u: number): Point {
  const x = Math.cos(u)
  const y = Math.sin(u) * Math.cos(INCLINATION)
  const n = node * RADIANS
  return [Math.atan2(x * Math.sin(n) + y * Math.cos(n), x * Math.cos(n) - y * Math.sin(n)) / RADIANS, Math.asin(Math.sin(u) * Math.sin(INCLINATION)) / RADIANS]
}

/**
 * The orbit whose ascending half passes over `at`: its node and the argument
 * of the pass.
 */
function through([lon, lat]: Point): { node: number, u0: number } {
  const u0 = Math.asin(Math.sin(lat * RADIANS) / Math.sin(INCLINATION))
  return { node: lon - Math.atan2(Math.sin(u0) * Math.cos(INCLINATION), Math.cos(u0)) / RADIANS, u0 }
}

/**
 * One instrument's silhouette, in its hue under the ink's outline.
 */
function glyph(sc: Scene, kind: Glyph, parent: Element): SVGGElement {
  const group = sc.g({}, parent)
  sc.el('path', { class: `tk-glyph tk-glyph-${kind}`, d: SHAPES[kind], transform: kind === 'pier' ? 'translate(0 5.5) scale(0.68)' : null }, group)
  return group
}

/**
 * A dimension as slide 3 draws one: a shaft stopping short of two slim filled
 * heads with a witness tick across each end, from `from` to `to` along the
 * axis `along` at the cross coordinate `at`.
 */
function dimension(along: 'x' | 'y', at: number, from: number, to: number): { heads: string, line: string } {
  const k = Math.sign(to - from)
  const point = (a: number, b: number): string => along === 'x' ? `${fx(a)} ${fx(at + b)}` : `${fx(at + b)} ${fx(a)}`
  const head = (a: number, dir: number): string =>
    `M${point(a, 0)}L${point(a + dir * 16, -5.5)}Q${point(a + dir * 12.5, 0)} ${point(a + dir * 16, 5.5)}Z`
  return {
    heads: head(from, k) + head(to, -k),
    line : `M${point(from + k * 11.2, 0)}L${point(to - k * 11.2, 0)}M${point(from, -10)}L${point(from, 10)}M${point(to, -10)}L${point(to, 10)}`
  }
}

/**
 * The plots of what each study found, each drawn into `box` and returning the
 * step that moves it from the moments `lapse` reads.
 */
type Box = { h: number, w: number, x: number, y: number }
type Plot = (sc: Scene, parent: Element, box: Box, lapse: (key: keyof typeof MOMENTS) => number) => () => void

const PLOTS: Record<string, Plot> = {
  hay(sc, parent, box, lapse) {
    const base = box.y + box.h
    const top  = box.y + 30
    const x    = (v: number): number => box.x + (v + 8) / 16 * box.w
    const bars = Array.from({ length: 14 }, (_, k) => {
      const v = -8 + (k + 0.5) * 16 / 14
      const h = (base - top - 8) * Math.exp(-0.5 * ((v + 1) / 3.3) ** 2)
      const part = sc.el('rect', { class: 'tk-bar', height: h, rx: 2, width: box.w / 14 - 3, x: x(-8 + k * 16 / 14) + 1.5, y: base - h }, parent)
      return { distance: Math.abs(v), part }
    })
    sc.el('path', { class: 'tk-axis', d: `M${box.x} ${base}H${box.x + box.w}` }, parent)
    sc.el('path', { class: 'tk-axis tk-axis-dash', d: `M${fx(x(0))} ${top}V${base}` }, parent)
    const mean = sc.g({}, parent)
    sc.el('path', { class: 'tk-axis tk-axis-mean', d: `M0 ${top + 4}V${base}` }, mean)
    sc.el('path', { class: 'tk-ink-fill', d: `M-7 ${top - 8}h14l-7 11z` }, mean)
    const spread = sc.g({}, parent)
    const { heads, line } = dimension('x', top - 18, x(-4.3), x(2.3))
    sc.el('path', { class: 'tk-axis', d: line }, spread)
    sc.el('path', { class: 'tk-ink-fill', d: heads }, spread)
    const mid = (x(-4.3) + x(2.3)) / 2
    return () => {
      for (const bar of bars) {
        const p = Math.max(0.001, prog(lapse('hay') - 0.2 - bar.distance * 0.05, 0.7, true))
        bar.part.setAttribute('transform', `translate(0 ${fx(base * (1 - p))}) scale(1 ${p.toFixed(3)})`)
      }
      mean.setAttribute('opacity', fx(prog(lapse('hay') - 0.6, 0.4)))
      mean.setAttribute('transform', `translate(${fx(lerp(x(0), x(-1), prog(lapse('low'), 0.9, true)))} 0)`)
      const p = Math.max(0.001, prog(lapse('spread'), 0.8, true))
      spread.setAttribute('transform', `translate(${fx(mid)} 0) scale(${p.toFixed(3)} 1) translate(${fx(-mid)} 0)`)
    }
  },
  fan(sc, parent, box, lapse) {
    const offsets = [-0.6, 0.45, -0.3, 0.65]
    const half    = box.h / offsets.length / 2
    const rows    = offsets.map((offset, k) => {
      const y = box.y + box.h * (k + 0.5) / offsets.length
      const gap = sc.el('rect', { class: 'tk-gap', height: Math.abs(offset * half), width: box.w, x: box.x, y: Math.min(y, y + offset * half) }, parent)
      sc.el('path', { class: 'tk-axis tk-axis-dash', d: `M${box.x} ${fx(y)}H${box.x + box.w}` }, parent)
      const line = sc.el('path', { class: 'tk-study-line', d: `M${box.x} ${fx(y)}H${box.x + box.w}` }, parent)
      return { gap, line, offset: offset * half }
    })
    return () => rows.forEach((row, k) => {
      const draw = Math.max(0.001, prog(lapse('fan') - 0.3 - k * 0.09, 0.7))
      const off  = prog(lapse('konst') - k * 0.11, 0.9, true)
      row.line.setAttribute('transform', `translate(0 ${fx(row.offset * off)}) translate(${box.x} 0) scale(${draw.toFixed(3)} 1) translate(${-box.x} 0)`)
      row.gap.setAttribute('opacity', fx(0.2 * off))
    })
  },
  ray(sc, parent, box, lapse) {
    const random = seeded(23)
    const mid    = box.y + box.h * 0.34
    const jump   = box.h * 0.36
    const dx     = box.w / 32
    const points = Array.from({ length: 33 }, (_, k): Point => [box.x + k * dx, mid + (random() - 0.5) * box.h * 0.12])
    const path   = (list: readonly Point[]): string => `M${list.map(([x, y]) => `${fx(x)} ${fx(y)}`).join('L')}`
    sc.el('path', { class: 'tk-study-line tk-study-dotted', d: `M${box.x} ${fx(mid)}H${box.x + box.w}` }, parent)
    const first  = sc.el('path', { class: 'tk-record', d: path(points.slice(0, 18)), pathLength: 1 }, parent)
    const later  = sc.g({}, parent)
    const second = sc.el('path', { class: 'tk-record', d: path(points.slice(17)), pathLength: 1 }, later)
    const jx     = points[17]![0] + 10
    const bar    = sc.g({}, parent)
    const { heads, line } = dimension('y', Math.round(jx), mid, mid + jump)
    sc.el('path', { class: 'tk-axis', d: line }, bar)
    sc.el('path', { class: 'tk-ink-fill', d: heads }, bar)
    return () => {
      for (const [part, v] of [[first, prog(lapse('ray') - 0.4, 1.3, true)], [second, prog(lapse('alt'), 1.3, true)]] as const) {
        part.style.strokeDasharray = `${v.toFixed(4)} 2`
        part.style.opacity = fx(clamp(v * 20))
      }
      const j = prog(lapse('jumps'), 0.9, true)
      later.setAttribute('transform', `translate(0 ${fx(jump * j)})`)
      bar.setAttribute('opacity', fx(clamp(j * 3)))
    }
  },
  ours(sc, parent, box, lapse) {
    const cx    = box.x + box.w / 2
    const gy    = box.y + box.h - 20
    const track = box.y + 12
    const [from, to] = [box.x + 30, box.x + box.w - 30]
    sc.el('path', { class: 'tk-study-line tk-study-dotted', d: `M${box.x} ${track}H${fx(box.x + box.w)}`, opacity: 0.6 }, parent)
    const done  = sc.el('path', { class: 'tk-study-line' }, parent)
    const beam  = sc.el('path', { class: 'tk-study-line tk-study-beam' }, parent)
    const craft = sc.g({}, parent)
    site.craft(sc.g({ transform: `translate(0 ${track})` }, craft), 0.5)
    const level = sc.el('path', { class: 'tk-study-line', d: `M${box.x + 6} ${gy - 30}H${box.x + box.w - 6}` }, parent)
    glyph(sc, 'pier', sc.g({ transform: `translate(${cx} ${gy}) scale(1.3)` }, parent))
    return () => {
      const share = ((lapse('none') % 4.2) + 4.2) % 4.2 / 4.2
      const x     = lerp(from, to, share)
      const shown = prog(share, 0.12, true) * (1 - prog(share - 0.88, 0.12, true))
      craft.setAttribute('transform', `translate(${fx(x)} 0)`)
      craft.setAttribute('opacity', fx(shown))
      done.setAttribute('d', `M${box.x} ${track}H${fx(x)}`)
      done.setAttribute('opacity', fx(0.6 * shown))
      beam.setAttribute('d', `M${fx(x)} ${box.y + 30}V${gy - 16}`)
      beam.style.opacity = fx(prog(lapse('level'), 0.7) * shown * (1 - prog(Math.abs(x - cx) - 18, 46, true)))
      const lv = Math.max(0.001, prog(lapse('scratch'), 0.9, true))
      level.setAttribute('transform', `translate(${box.x + 6} 0) scale(${lv.toFixed(3)} 1) translate(${-box.x - 6} 0)`)
    }
  }
}

/**
 * Slide 4 in its five beats: the globe forming under SWOT's orbit, then each
 * study's place in turn.
 */
export const OTHERS: Slide = {
  beats : ['The orbit', 'Bass Strait', 'The East Coast', 'The Atlantic', 'Maine'],
  cls   : 'tk-others',
  name  : 'What others measured',

  draw(sc) {
    heading(sc, 'RELATED WORK', 'What others measured')
    const stage = sc.g({}, sc.g({}))
    const halo  = sc.el('circle', { class: 'tk-globe-halo', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r * 1.16 }, stage)
    const back  = sc.el('path', { class: 'tk-orbit tk-orbit-back' }, stage)
    const sea   = sc.el('circle', { class: 'tk-globe-sea', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r }, stage)
    const clipId = sc.id('disc')
    const disc   = sc.el('circle', { cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r - 1.5 }, sc.el('clipPath', { id: clipId }, sc.defs))
    const inner  = sc.g({ 'clip-path': `url(#${clipId})` }, stage)
    const grat   = sc.el('path', { class: 'tk-grat' }, inner)
    const coast  = sc.el('path', { class: 'tk-land' }, inner)
    const world  = sc.el('circle', { class: 'tk-orbit tk-world', cx: GLOBE.cx, cy: GLOBE.cy, r: GLOBE.r + 18 }, stage)
    const marks  = sc.g({}, inner)
    const front  = sc.el('path', { class: 'tk-orbit tk-orbit-front', pathLength: 1 }, stage)
    const craft  = sc.g({}, stage)
    site.craft(craft, 0.5)
    const study = (list: readonly Point[], kind: Glyph, ring: string) => {
      const group = sc.g({}, marks)
      return {
        group,
        items: list.map(at => {
          const part = sc.g({}, group)
          const halo = sc.el('circle', { class: `tk-ring ${ring}`, r: 8 }, part)
          glyph(sc, kind, part)
          return { at, halo, part }
        })
      }
    }
    const hay = study(HAY, 'buoy', 'tk-ring-blue')
    const fan = study(FAN, 'station', 'tk-ring-blue')
    const ray = study(RAY, 'staff', 'tk-ring-warm')
    const track = sc.el('path', { class: 'tk-track' }, inner)
    const maine = sc.g({}, marks)
    const ripple = sc.el('circle', { class: 'tk-ring tk-ring-warm', r: 12 }, maine)
    glyph(sc, 'pier', sc.g({ transform: 'scale(1.4)' }, maine))
    const focus = sc.el('circle', { class: 'tk-ring tk-ring-blue tk-focus', r: 40 }, inner)

    const ledger = sc.g({}, sc.g({}))
    const box: Box = {
      h: LEDGER.open - 60 - LEDGER.margin, w: LEDGER.width - 372 - LEDGER.margin, x: LEDGER.x + 372, y: 60
    }
    const lapses = new Map<keyof typeof MOMENTS, number>()
    const lapse = (key: keyof typeof MOMENTS): number => lapses.get(key) ?? -1
    const entries = STUDIES.map((entry, index) => {
      const group = sc.g({}, ledger)
      sc.el('path', { class: 'tk-rule', d: `M${LEDGER.x} 0H${LEDGER.x + LEDGER.width}` }, group)
      const spine = sc.el('rect', { class: 'tk-spine', height: 0, rx: 2.5, width: 5, x: LEDGER.x + 6, y: 10 }, group)
      const shut  = sc.g({}, group)
      glyph(sc, entry.glyph, sc.g({ transform: `translate(${LEDGER.x + 40} ${LEDGER.row / 2})` }, shut))
      sc.text(LEDGER.x + 66, LEDGER.row / 2 + 7, entry.who, `tk-label-ink tk-entry-who-s ${index === 3 ? 'tk-is-toronto' : ''}`, {}, shut)
      const figure = sc.text(LEDGER.x + LEDGER.width - LEDGER.margin, LEDGER.row / 2 + 7, entry.fig, 'tk-note tk-entry-fig-s tk-end', {}, shut)
      const clipId = sc.id(`entry${index}`)
      const clip   = sc.el('rect', { height: LEDGER.row, rx: 12, width: LEDGER.width, x: LEDGER.x, y: 0 }, sc.el('clipPath', { id: clipId }, sc.defs))
      const open   = sc.g({ 'clip-path': `url(#${clipId})` }, group)
      const face   = sc.g({}, open)
      const header = glyph(sc, entry.glyph, sc.g({ transform: `translate(${HEADER.x} ${HEADER.y})` }, face))
      const ring   = sc.el('circle', { class: `tk-ring ${index === 3 ? 'tk-ring-warm' : 'tk-ring-blue'}`, cx: HEADER.x, cy: HEADER.y, r: 8 }, face)
      sc.text(LEDGER.x + 66, 46, entry.who, `tk-label-ink tk-entry-who ${index === 3 ? 'tk-is-toronto' : ''}`, {}, face)
      const fig  = sc.text(LEDGER.x + LEDGER.margin, 106, entry.fig, 'tk-fig-s', {}, face)
      const note = sc.text(LEDGER.x + LEDGER.margin, 146, entry.note, 'tk-note', {}, face)
      const plot = PLOTS[entry.plot]!(sc, face, box, lapse)
      return { clip, entry, fig, figure, group, header, note, open, plot, ring, shut, spine }
    })
    const couriers = STUDIES.map((entry, index) => {
      const lift = sc.el('circle', { class: `tk-ring ${index === 3 ? 'tk-ring-warm' : 'tk-ring-blue'}`, r: 8 })
      const wake = sc.el('path', { class: `tk-wake ${index === 3 ? 'tk-ring-warm' : 'tk-ring-blue'}` })
      return { group: glyph(sc, entry.glyph, sc.g()), lift, wake }
    })

    let seen = ''
    const rise = (part: SVGElement, p: number, dy = 14): void => {
      part.setAttribute('opacity', fx(clamp(p * 2)))
      part.setAttribute('transform', `translate(0 ${fx(dy * (1 - p))})`)
    }
    const ping = (part: SVGElement, at: number, r0: number, r1: number, length = 1): void => {
      const q = clamp(at / length)
      part.setAttribute('r', fx(lerp(r0, r1, cubicOut(q))))
      part.setAttribute('opacity', fx(q < 1 && at > 0 ? 0.9 * (1 - q) * clamp(q * 8) : 0))
    }

    sc.tick(s => {
      const since = [0, 1, 2, 3, 4].map(beat => s.p(beat, 1e4, 0, v => v) * 1e4)
      const sec   = s.seconds()
      for (const key of Object.keys(MOMENTS) as (keyof typeof MOMENTS)[]) lapses.set(key, since[MOMENTS[key][0]]! - MOMENTS[key][1])
      const turned = VIEWS.slice(1).reduce<View>((view, to, index) => {
        const p = prog(since[index + 1]!, TURN, true)
        const lon = view.lon + (((to.lon - view.lon + 540) % 360) - 180) * p
        return { lat: lerp(view.lat, to.lat, p), lon, z: view.z * (to.z / view.z) ** p }
      }, VIEWS[0]!)
      const radius = GLOBE.r * lerp(0.9, 1, prog(since[0]!, 1.6))
      const zoomed = radius * turned.z
      const P      = globe(turned, zoomed)
      stage.setAttribute('opacity', fx(prog(since[0]!, 0.7)))
      sea.setAttribute('r', fx(radius))
      disc.setAttribute('r', fx(radius - 1.5))
      halo.setAttribute('r', fx(radius * 1.16))
      world.setAttribute('r', fx(radius + 18))
      const key = `${turned.lon.toFixed(2)} ${turned.lat.toFixed(2)} ${zoomed.toFixed(1)}`
      if (key !== seen) {
        seen = key
        let d = ''
        const line = (points: readonly (readonly [number, number, number])[]): void => {
          let pen = false
          for (const [x, y, z] of points) {
            if (z < 0) pen = false
            else {
              d  += `${pen ? 'L' : 'M'}${fx(x)} ${fx(y)}`
              pen = true
            }
          }
        }
        for (let lon = -180; lon < 180; lon += 30) line(Array.from({ length: 43 }, (_, k) => P(lon, -84 + 4 * k)))
        for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 91 }, (_, k) => P(-180 + 4 * k, lat)))
        grat.setAttribute('d', d)
        coast.setAttribute('d', RINGS.map(ring => ring.map(([lon, lat]) => P(lon, lat))).filter(ring => ring.some(p => p[2] > 0))
          .map(ring => `M${ring.map(p => `${fx(p[0])} ${fx(p[1])}`).join('L')}Z`).join(''))
      }
      const index = [1, 2, 3, 4].reduce((n, beat) => since[beat]! > TURN / 2 ? beat : n, 0)
      const pass  = { ...through(PASSES[index]!.at), ...PASSES[index]! }
      const V     = toView(turned.lon, turned.lat)
      const above = (u: number): readonly [number, number, number, number] => {
        const [x, y, z] = V(...sub(pass.node, u))
        return [GLOBE.cx + zoomed * ALTITUDE * x, GLOBE.cy - zoomed * ALTITUDE * y, z, ALTITUDE * Math.hypot(x, y)]
      }
      const u    = pass.u0 + pass.pace * lapse(pass.when)
      const draw = prog(lapse('checked') - 1, 1.4, true)
      const gone = 1 - prog(since[1]! - 0.2, 0.7)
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
        front.setAttribute('d', near || 'M0 0')
        back.setAttribute('d', far)
      }
      front.style.opacity = fx(gone * (draw > 0 ? 1 : 0))
      back.style.opacity  = fx(gone * draw * 0.8)
      const [kx, ky, kz, kh] = above(u)
      const [nx, ny]         = above(u + 0.02)
      const turning = [1, 2, 3, 4].reduce((f, beat) => f * rest(clamp((Math.abs(since[beat]! - TURN / 2) - TURN / 2) / 0.4)), 1)
      const clip    = lerp(1, clamp((radius - 12 - Math.hypot(kx - GLOBE.cx, ky - GLOBE.cy)) / 40), clamp((turned.z - 1) / 0.4))
      const shown   = (kz > 0 ? 1 : clamp((kh - 1) / 0.04)) * clip * turning
      craft.setAttribute('transform', `translate(${fx(kx)} ${fx(ky)}) rotate(${fx(Math.atan2(ny - ky, nx - kx) / RADIANS)}) scale(0.3)`)
      craft.setAttribute('opacity', fx(shown * clamp((draw - 0.5) / 0.3)))
      let trail = ''
      if (index > 0) {
        const from = Math.max(u - 1, pass.u0 + pass.pace * (lapse(pass.when) - since[index]! + TURN))
        for (let v = from; v <= u; v += 0.01) {
          const [x, y, z] = P(...sub(pass.node, v))
          if (z > 0) trail += `${trail ? 'L' : 'M'}${fx(x)} ${fx(y)}`
        }
      }
      track.setAttribute('d', trail || 'M0 0')
      track.setAttribute('opacity', fx(trail ? 0.85 * turning : 0))

      hay.group.setAttribute('opacity', fx(lerp(1, 0.3, prog(lapse('fan'), 0.7))))
      fan.group.setAttribute('opacity', fx(lerp(1, 0.3, prog(lapse('ray'), 0.7))))
      ray.group.setAttribute('opacity', fx(lerp(1, 0.3, prog(lapse('none'), 0.7))))
      const place = (list: typeof hay, at: number, step: number, hop: (k: number) => number): void => list.items.forEach((item, k) => {
        const [x, y, z] = P(...item.at)
        const p = prog(at + (-k * step), 0.7, true)
        item.part.setAttribute('transform', `translate(${fx(x)} ${fx(y + hop(k))}) scale(${Math.max(0.001, p).toFixed(3)})`)
        item.part.setAttribute('opacity', fx(rest(clamp((z - 0.02) / 0.1)) * clamp(p * 3)))
      })
      place(hay, lapse('buoys') + 0.2, -0.09, k => 2.5 * Math.sin(sec * 2.4 + k * 1.7))
      place(fan, lapse('noaa'), -0.07, () => 0)
      place(ray, lapse('ray') + 0.4, -0.06, k => -14 * Math.sin(Math.PI * prog(lapse('jumps') - k * 0.045, 0.52, true)))
      hay.items.forEach((item, k) => ping(item.halo, lapse('buoys') - 0.4 - k * 0.26 + 0.8, 8, 30))
      ray.items.forEach((item, k) => ping(item.halo, lapse('jumps') - k * 0.045 - 0.1 + 0.52 - 0.52, 7, 26, 0.9))
      const [mx, my, mz] = P(...MAINE)
      const mp = prog(lapse('neu'), 0.8, true)
      maine.setAttribute('transform', `translate(${fx(mx)} ${fx(my)}) scale(${Math.max(0.001, mp).toFixed(3)})`)
      maine.setAttribute('opacity', fx(rest(clamp(mz / 0.1)) * clamp(mp * 3)))
      const rp = lapse('neu') > 0 ? (lapse('neu') / 1.7) % 1 : 0
      ripple.setAttribute('r', fx(12 + 30 * rp))
      ripple.setAttribute('opacity', fx(lapse('neu') > 0 ? 0.9 * (1 - rp) * clamp(rp * 8) : 0))

      const act  = OPENS.reduce((n, key, i) => lapse(key) >= 0 ? i : n, -1)
      const deal = prog(lapse('bass') + 0.5, 0.9, true)
      ledger.setAttribute('opacity', fx(deal))
      ledger.setAttribute('transform', `translate(${fx(50 * (1 - deal))} 0)`)
      const tops: number[] = []
      const heights: number[] = []
      let y = LEDGER.top
      entries.forEach((en, i) => {
        const open = prog(lapse(OPENS[i]!), 0.9, true) - (i < 3 ? prog(lapse(OPENS[i + 1]!), 0.9, true) : 0)
        const h    = lerp(LEDGER.row, LEDGER.open, open)
        tops.push(y)
        heights.push(h)
        en.group.setAttribute('transform', `translate(0 ${fx(y)})`)
        en.clip.setAttribute('height', fx(h))
        en.shut.setAttribute('opacity', fx(lerp(lapse(OPENS[i]!) < -0.45 ? 0.45 : 1, 0, clamp(open * 2))))
        en.figure.setAttribute('opacity', i < 3 ? fx(prog(lapse(OPENS[i + 1]!) - 0.6, 0.6, true)) : '0')
        en.open.setAttribute('opacity', fx(clamp(open * 2 - 1)))
        rise(en.fig, prog(lapse(en.entry.figAt), 0.8, true), 12)
        rise(en.note, prog(lapse(en.entry.noteAt) - (en.entry.figAt === en.entry.noteAt ? 0.3 : 0), 0.8, true), 10)
        en.plot()
        y += h + LEDGER.gap
      })

      const aim  = act >= 0 ? FOCUS[act] : null
      const land = prog(act >= 0 ? lapse(OPENS[act]!) - (TURN - 0.3) : -1, 0.7, true)
      const fade = act >= 0 && act < 3 ? 1 - prog(lapse(OPENS[act + 1]!) + 0.3, 0.3, true) : 1
      if (aim) {
        const [x, y2, z] = P(aim.at[0], aim.at[1])
        focus.setAttribute('cx', fx(x))
        focus.setAttribute('cy', fx(y2))
        focus.setAttribute('r', fx(aim.r * Math.max(0.001, land)))
        focus.setAttribute('opacity', fx(rest(clamp(z / 0.1)) * clamp(land * 3) * fade))
      } else focus.setAttribute('opacity', '0')
      world.setAttribute('opacity', fx(clamp((act === 2 ? land : 0) * 1.5) * fade))
      world.style.strokeDashoffset = fx(-sec * 14)

      couriers.forEach((courier, i) => {
        const at   = lapse(OPENS[i]!) - (TURN - 0.3) - 0.5
        const t    = prog(at, 1.1, true)
        const live = at > 0 && t < 1
        const [ax, ay] = P(...LIFTS[i]!)
        const to   = [HEADER.x, tops[i]! + HEADER.y] as const
        const bow  = (q: number): Point => {
          const u1 = 1 - q
          const mid = [(ax + to[0]) / 2, Math.min(ay, to[1]) - 90] as const
          return [u1 * u1 * ax + 2 * u1 * q * mid[0] + q * q * to[0], u1 * u1 * ay + 2 * u1 * q * mid[1] + q * q * to[1]]
        }
        const [bx, by] = bow(t)
        courier.lift.setAttribute('cx', fx(ax))
        courier.lift.setAttribute('cy', fx(ay))
        ping(courier.lift, at + 0.1, 8, 34)
        courier.group.setAttribute('transform', `translate(${fx(bx)} ${fx(by)}) scale(${(lerp(i === 3 ? 1.4 : 1, 1, t) + 0.5 * Math.sin(Math.PI * t)).toFixed(3)})`)
        courier.group.setAttribute('opacity', live ? fx(rest(clamp(t / 0.06))) : '0')
        if (live) courier.wake.setAttribute('d', Array.from({ length: 17 }, (_, k) => bow(Math.max(0, t - 0.22) + k / 16 * Math.min(t, 0.22))).map(([x, y3], k) => `${k ? 'L' : 'M'}${fx(x)} ${fx(y3)}`).join(''))
        courier.wake.setAttribute('opacity', live ? fx(0.55 * rest(clamp(t / 0.1)) * (1 - rest(clamp((t - 0.6) / 0.35)))) : '0')
        entries[i]!.header.setAttribute('opacity', t >= 1 ? '1' : '0')
        ping(entries[i]!.ring, at + 1.1 - 0.15, 8, 30)
        entries[i]!.spine.setAttribute('height', fx(Math.max(0, heights[i]! - 20) * prog(at + 1.1 - 0.2, 0.7, true)))
        entries[i]!.spine.setAttribute('opacity', fx(clamp((heights[i]! - LEDGER.row) / (LEDGER.open - LEDGER.row) * 1.5)))
      })
      void settle
    })
  }
}
