/**
 * Slide 4's ledger of the four studies: each entry shut to a line or open on
 * its figure and plot, and the instruments that lift off the globe and set
 * down in the entries' headers.
 */
import { type Point, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { glyph } from './glyph.ts'
import { fx, ping, prog, rest, rise } from './motion.ts'
import type { Frame } from './orb.ts'
import { type Box, PLOTS } from './plots.ts'
import { HEADER, LEDGER, LIFTS, OPENS, STUDIES, type Moment } from './studies.ts'

/**
 * The seconds since a spoken moment, negative before it.
 */
type Lapse = (key: Moment) => number

/**
 * Where the plots draw in an open entry.
 */
const PLOT: Box = {
  h: LEDGER.open - 60 - LEDGER.margin,
  w: LEDGER.width - 372 - LEDGER.margin,
  x: LEDGER.x + 372,
  y: 60
}

/**
 * The seconds after each entry opens at which its instrument lifts off, and
 * the seconds the flight to the entry takes.
 */
const FLIGHT = { after: [1.8, 2, 2.1, 2.3], length: 1.1 } as const

/**
 * The seconds by which the recorded talk's ledger trails a spoken moment the
 * rest of the slide follows.
 */
const LATE: Partial<Record<Moment, number>> = { ray: 0.016 }

/**
 * An entry's ring class: the new gauge's is warm, the studies' blue.
 */
const ringOf = (index: number): string => (index === 3 ? 'tk-ring-warm' : 'tk-ring-blue')

/**
 * One entry: its rule and spine, the shut line with its figure at the right,
 * and the open face under a clip the entry's height opens.
 */
function entryOf(sc: Scene, ledger: Element, entry: (typeof STUDIES)[number], index: number, lapse: Lapse) {
  const group = sc.g({}, ledger)
  sc.el('path', { class: 'tk-rule', d: `M${LEDGER.x} 0H${LEDGER.x + LEDGER.width}` }, group)
  const spine = sc.el('rect', { class: 'tk-spine', height: 0, rx: 2.5, width: 5, x: LEDGER.x + 6, y: 10 }, group)
  const shut = sc.g({}, group)
  const who = `tk-label-ink ${index === 3 ? 'tk-is-toronto' : ''}`
  glyph(sc, entry.glyph, sc.g({ transform: `translate(${LEDGER.x + 40} ${LEDGER.row / 2})` }, shut))
  sc.text(LEDGER.x + 66, LEDGER.row / 2 + 7, entry.who, `${who} tk-entry-who-s`, {}, shut)
  const figure = sc.text(
    LEDGER.x + LEDGER.width - LEDGER.margin,
    LEDGER.row / 2 + 7,
    entry.fig,
    'tk-note tk-entry-fig-s tk-end',
    {},
    shut
  )
  const clipId = sc.id(`entry${index}`)
  const clip = sc.el(
    'rect',
    { height: LEDGER.row, rx: 12, width: LEDGER.width, x: LEDGER.x, y: 0 },
    sc.el('clipPath', { id: clipId }, sc.defs)
  )
  const open = sc.g({ 'clip-path': `url(#${clipId})` }, group)
  const face = sc.g({}, open)
  const header = glyph(sc, entry.glyph, sc.g({ transform: `translate(${HEADER.x} ${HEADER.y})` }, face))
  const ring = sc.el('circle', { class: `tk-ring ${ringOf(index)}`, cx: HEADER.x, cy: HEADER.y, r: 8 }, face)
  sc.text(LEDGER.x + 66, 46, entry.who, `${who} tk-entry-who`, {}, face)
  const fig = sc.text(LEDGER.x + LEDGER.margin, 106, entry.fig, 'tk-fig-s', {}, face)
  const note = sc.text(LEDGER.x + LEDGER.margin, 146, entry.note, 'tk-note tk-entry-note', {}, face)
  const plot = PLOTS[entry.plot]!(sc, face, PLOT, lapse)
  return { clip, entry, fig, figure, group, header, note, open, plot, ring, shut, spine }
}

type Entry = ReturnType<typeof entryOf>

/**
 * The ledger's group and its four entries.
 */
export function buildLedger(sc: Scene, lapse: Lapse): { entries: Entry[]; ledger: SVGGElement } {
  const ledger = sc.g({}, sc.g({}))
  const entries = STUDIES.map((entry, index) => entryOf(sc, ledger, entry, index, lapse))
  return { entries, ledger }
}

/**
 * One entry laid at `y`: opened by its own moment and shut by the next's, with
 * its figure and note rising and its plot stepped. Returns its height.
 */
function layEntry(en: Entry, index: number, y: number, spoken: Lapse): number {
  const lapse: Lapse = key => spoken(key) - (LATE[key] ?? 0)
  const open = prog(lapse(OPENS[index]!), 0.9, true) - (index < 3 ? prog(lapse(OPENS[index + 1]!), 0.9, true) : 0)
  const h = lerp(LEDGER.row, LEDGER.open, open)
  en.group.setAttribute('transform', `translate(0 ${fx(y)})`)
  en.clip.setAttribute('height', fx(h))
  en.shut.setAttribute('opacity', fx(lerp(lapse(OPENS[index]!) < 0.45 ? 0.45 : 1, 0, clamp(open * 2))))
  en.figure.setAttribute('opacity', index < 3 ? fx(prog(lapse(OPENS[index + 1]!) - 0.6, 0.6, true)) : '0')
  en.open.setAttribute('opacity', fx(clamp(open * 2 - 1)))
  rise(en.fig, prog(lapse(en.entry.figAt), 0.8, true), 12)
  rise(en.note, prog(lapse(en.entry.noteAt) - (en.entry.figAt === en.entry.noteAt ? 0.3 : 0), 0.8, true), 10)
  en.plot()
  return h
}

/**
 * The ledger for the frame: dealt in on the first entry's moment, then each
 * entry laid under the one before. Returns the entry the talk has reached, and
 * each entry's top and height.
 */
export function openLedger(
  ledger: Element,
  entries: readonly Entry[],
  lapse: Lapse
): { act: number; heights: number[]; tops: number[] } {
  const deal = prog(lapse('bass') + 0.5, 0.9, true)
  ledger.setAttribute('opacity', fx(deal))
  ledger.setAttribute('transform', `translate(${fx(50 * (1 - deal))} 0)`)
  const tops: number[] = []
  const heights: number[] = []
  let y = LEDGER.top
  entries.forEach((en, index) => {
    const h = layEntry(en, index, y, lapse)
    tops.push(y)
    heights.push(h)
    y += h + LEDGER.gap
  })
  return { act: OPENS.reduce((n, key, i) => (lapse(key) >= 0 ? i : n), -1), heights, tops }
}

/**
 * The instrument of each study, with the ring it lifts off in and the wake it
 * leaves.
 */
export function buildCouriers(sc: Scene) {
  return STUDIES.map((entry, index) => {
    const lift = sc.el('circle', { class: `tk-ring ${ringOf(index)}`, r: 8 })
    const wake = sc.el('path', { class: `tk-wake ${ringOf(index)}` })
    return { group: glyph(sc, entry.glyph, sc.g()), lift, wake }
  })
}

type Courier = ReturnType<typeof buildCouriers>[number]

/**
 * The point `q` of the way along the arc from `from` to `to`, which bows up
 * 90 above the higher end.
 */
function bow(from: Point, to: Point, q: number): Point {
  const inv = 1 - q
  const mid = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - 90] as const
  return [
    inv * inv * from[0] + 2 * inv * q * mid[0] + q * q * to[0],
    inv * inv * from[1] + 2 * inv * q * mid[1] + q * q * to[1]
  ]
}

/**
 * Courier `index` lifting off its place on the globe, arcing to its entry's
 * header, and setting down there, where the header takes its place.
 */
function flyCourier(courier: Courier, entry: Entry, index: number, f: Frame, top: number, height: number): void {
  const at = f.lapse(OPENS[index]!) - FLIGHT.after[index]!
  const t = prog(at, FLIGHT.length, true)
  const live = at > 0 && t < 1
  const from = f.P(...LIFTS[index]!)
  const to = [HEADER.x, top + HEADER.y] as const
  const [bx, by] = bow([from[0], from[1]], to, t)
  courier.lift.setAttribute('cx', fx(from[0]))
  courier.lift.setAttribute('cy', fx(from[1]))
  ping(courier.lift, at + 0.1, 8, 34)
  courier.group.setAttribute(
    'transform',
    `translate(${fx(bx)} ${fx(by)}) scale(${(lerp(index === 3 ? 1.4 : 1, 1, t) + 0.5 * Math.sin(Math.PI * t)).toFixed(3)})`
  )
  courier.group.setAttribute('opacity', live ? fx(rest(clamp(t / 0.06))) : '0')
  if (live)
    courier.wake.setAttribute(
      'd',
      Array.from({ length: 17 }, (_, k) =>
        bow([from[0], from[1]], to, Math.max(0, t - 0.22) + (k / 16) * Math.min(t, 0.22))
      )
        .map(([x, y], k) => `${k ? 'L' : 'M'}${fx(x)} ${fx(y)}`)
        .join('')
    )
  courier.wake.setAttribute(
    'opacity',
    live ? fx(0.55 * rest(clamp(t / 0.1)) * (1 - rest(clamp((t - 0.6) / 0.35)))) : '0'
  )
  entry.header.setAttribute('opacity', t >= 1 ? '1' : '0')
  ping(entry.ring, at - FLIGHT.length + 0.15, 8, 30)
  entry.spine.setAttribute('height', fx(Math.max(0, height - 20) * prog(at - FLIGHT.length + 0.2, 0.7, true)))
  entry.spine.setAttribute('opacity', fx(clamp(((height - LEDGER.row) / (LEDGER.open - LEDGER.row)) * 1.5)))
}

/**
 * Every courier for the frame, over the entries laid at `tops` with `heights`.
 */
export function flyCouriers(
  couriers: readonly Courier[],
  entries: readonly Entry[],
  f: Frame,
  tops: readonly number[],
  heights: readonly number[]
): void {
  couriers.forEach((courier, index) => flyCourier(courier, entries[index]!, index, f, tops[index]!, heights[index]!))
}
