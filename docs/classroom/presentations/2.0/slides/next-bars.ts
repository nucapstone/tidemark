/**
 * Slide 12's schematic bars. At one gauge the boundary between the two
 * sources of error moves until the shared passes pin it down.
 */
import type { Scene } from '../../beats/scene.ts'
import { stroke } from './casebook-icons.ts'
import { glide, quadInOut, sprung } from './eased.ts'
import * as move from './motion.ts'
import * as data from './next-data.ts'
import { SAID } from './next-said.ts'
import * as time from './timeline.ts'

const { BASE, BIG } = data
const { cut, h, w, x } = BIG
const TOP = BASE - h
const UBE = 'var(--tk-ube)'
export const AXIS = 'stroke:var(--tm-quiet)'
export const BLUE = 'var(--tk-toronto)'
export const DOT = 'var(--tm-toronto-shown)'
export const PEN = `stroke:${DOT}`
export const RIM = `stroke:${BLUE}`

/**
 * A ring of radius `r0` widened by `p` of its growth, its stroke with it.
 */
export function widen(ring: SVGElement, r0: number, p: number): void {
  const grown = 1 + 1.56 * p
  ring.setAttribute('r', move.fx(r0 * grown))
  ring.setAttribute('stroke-width', (2.5 * grown).toFixed(2))
}

/**
 * The blended color of the unsplit offset and the light that passes down it.
 */
function gradients(sc: Scene) {
  const mixed = sc.el('linearGradient', { id: sc.id('mixed'), x1: 0, x2: 0, y1: 1, y2: 0 }, sc.defs)
  const shine = sc.el('linearGradient', { id: sc.id('shine'), x1: 0, x2: 0, y1: 0, y2: 1 }, sc.defs)
  sc.el('stop', { offset: 0, 'stop-color': BLUE }, mixed)
  sc.el('stop', { offset: 1, 'stop-color': UBE }, mixed)
  for (const at of [0, 0.5, 1]) {
    sc.el(
      'stop',
      {
        offset: at,
        'stop-color': 'var(--tm-page)',
        'stop-opacity': at === 0.5 ? 0.35 : 0
      },
      shine
    )
  }
  return { mixed, shine }
}

/**
 * One two-part bar in the network or a smaller row in the plan.
 */
export function column(
  sc: Scene,
  parent: Element,
  cx: number,
  base: number,
  width: number,
  own: number,
  survey: number
) {
  const left = cx - width / 2
  const top = base - own - survey - 3
  const group = sc.g({}, parent)
  const d = data.barD(left, base - own, width, own, 2)
  sc.el('path', { d, fill: BLUE }, group)
  const high = sc.el('rect', { fill: UBE, height: survey, rx: 2, width, x: left, y: top }, group)
  return { cx, group, high, left, survey, top }
}

function offsetBar(sc: Scene) {
  const { mixed, shine } = gradients(sc)
  const d = data.barD(x, TOP, w, h, 6)
  const clip = sc.el('clipPath', { id: sc.id('bar') }, sc.defs)
  const group = sc.g()
  const whole = sc.el('path', { d, fill: `url(#${mixed.id})` }, group)
  const parts = sc.g({}, group)
  sc.el('path', { d }, clip)
  sc.el('path', { d: data.barD(x, BASE - cut, w, cut, 6), fill: BLUE }, parts)
  const upper = sc.el('rect', { fill: UBE, height: h - cut - 4, rx: 6, width: w, x, y: TOP }, parts)
  const glint = sc.el('rect', {
    'clip-path': `url(#${clip.id})`,
    fill: `url(#${shine.id})`,
    height: 160,
    width: w,
    x
  })
  return { glint, parts, upper, whole }
}

/**
 * The words beside Port Clyde's bar: its gauge, the question the shared passes
 * answer, and the name of each part.
 */
function words(sc: Scene) {
  const label = sc.text(x, 236, 'ONE GAUGE · PORT CLYDE', 'tk-label-ink')
  const ask = sc.text(220, 432, 'Which part is which?', 'stage-text-14')
  const survey = sc.text(220, TOP + 46, 'THE SURVEY’S PART', 'tk-label', {
    style: 'fill:var(--tk-ube)'
  })
  const swot = sc.text(220, BASE - 67, 'SWOT’S PART', 'tk-label', { style: 'fill:var(--tm-link)' })
  return (now: number): void => {
    const rise = -10 * time.run(now, SAID.split, 0.46, time.EASE.line)
    const asked = sprung(now, SAID.same, 0.18, 0.6)
    settle(label, arrived(now, SAID.tell), 12)
    settle(ask, asked, 14)
    move.alpha(ask, asked - arrived(now, SAID.together - 0.2))
    settle(survey, arrived(now, SAID.together + 0.4), 12, rise)
    settle(swot, arrived(now, SAID.together + 0.54), 12)
  }
}

/**
 * Port Clyde's offset, first mixed, then in two parts. The seam settles
 * where the two parts separate, and the survey alone lights up on “compare”.
 */
export function offset(sc: Scene) {
  const { glint, parts, upper, whole } = offsetBar(sc)
  const ink = 'stroke:var(--tm-ink)'
  const seam = stroke(sc, sc.svg, `M${x - 14} 0h${w + 28}`, ink, 3, {
    'stroke-dasharray': '8 6',
    'stroke-linecap': 'butt'
  })
  const check = sc.el('rect', {
    fill: 'none',
    height: h - cut + 6,
    rx: 8,
    stroke: 'var(--tm-ink)',
    'stroke-width': 3,
    width: w + 10,
    x: x - 5,
    y: TOP - 5
  })
  const base = stroke(sc, sc.svg, `M${x} ${BASE}H500`, AXIS, 1.5, { pathLength: 1 })
  const labels = words(sc)
  const lock = SAID.together
  const parted = lock + 0.1
  const { EASE, run } = time
  return (now: number): void => {
    move.drawn(base, run(now, SAID.tell - 0.7, 0.7, glide))
    labels(now)
    glint.setAttribute('y', move.fx(TOP - 160 + (((now * 1000) / 9) % (h + 300))))
    move.alpha(glint, run(now, SAID.error + 0.4, 0.4))
    const p = run(now, SAID.error, lock - SAID.error, EASE.line)
    move.place(seam, 0, BASE - cut - 70 * (1 - p) * Math.sin((now - SAID.error) * 2.6))
    move.alpha(seam, now < SAID.error + 0.6 ? 0 : 1 - run(now, lock + 0.2, 0.2, EASE.line))
    move.alpha(parts, now >= parted ? 1 : 0)
    move.alpha(whole, now >= parted ? 0 : 1)
    const lift = 20 * sprung(now, parted, 0.38, 0.9)
    /* The survey's part springs up on the word, holds, then settles halfway back. */
    const raised = 20 * sprung(now, SAID.split, 0.32, 0.52) - 10 * sprung(now, SAID.split + 0.97, 0.32, 0.52)
    move.place(upper, 0, -lift - raised)
    move.alpha(check, pulse(now, SAID.compare, 1.3))
  }
}

/**
 * How far a mark has arrived at `now`, having set out at `at`, on the fade the
 * recording brings every mark in on.
 */
export const arrived = (now: number, at: number): number => time.run(now, at, 0.5)

/**
 * A mark at progress `p` of its arrival: as strong as it is far along, `dy`
 * below its place at the start, and moved `shift` from that place.
 */
export function settle(part: SVGElement, p: number, dy = 0, shift = 0): void {
  move.alpha(part, p)
  move.place(part, 0, dy * (1 - p) + shift)
}

/**
 * The rise and fall of a mark that flashes once, eased in and out over each
 * half.
 */
export function pulse(now: number, start: number, length: number): number {
  return quadInOut(move.keyed([0, 1, 0], time.run(now, start, length, time.EASE.line)))
}
