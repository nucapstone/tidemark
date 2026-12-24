/**
 * Slide 13 brings back the seventeen targets, then holds the thanks,
 * the address and the replay command over the closing swell.
 */
import type { Scene, Slide } from '../../beats/scene.ts'
import { BOARD_HEAD, BOX } from '../../stage/schemas.ts'
import { coast, ready } from './closing-coast.ts'
import { LEAD, RECORDING, SAID, taken } from './closing-said.ts'
import { site } from './closing-site.ts'
import { lift, quadOut, sprung } from './eased.ts'
import * as move from './motion.ts'
import { TARGETS } from './targets-data.ts'
import * as time from './timeline.ts'

const { run } = time
const { left, right } = BOX
const APRICOT = 'var(--tm-apricot-text)'
const BLUE = 'var(--tm-link)'
const DETAIL = { style: 'font-size:34px;font-style:italic;fill:var(--tm-ink)' }
const HITS = TARGETS.filter(target => target.both).length
const MISSES = TARGETS.filter(target => target.far).length
const Y = 262
const FIRST = TARGETS.length - MISSES

/**
 * A circle at (`cx`, `Y`) grown from `from` of its size to the whole of it,
 * as opaque as its progress `p`.
 */
function grown(part: SVGElement, p: number, from: number, cx: number): void {
  move.popped(part, p, from, cx, Y)
  move.alpha(part, p)
}

/**
 * The three groups from slide 9, in order of result. The middle group
 * keeps its neutral rings when the other two take their marks.
 */
function mark(sc: Scene, parent: Element, i: number) {
  const cx = left + 14 + i * 46 + (i >= HITS ? 18 : 0) + (i >= FIRST ? 18 : 0)
  const ring = sc.el(
    'circle',
    {
      cx,
      cy: Y,
      fill: 'var(--tm-page)',
      r: 14,
      stroke: 'var(--tm-quiet)',
      'stroke-width': 2.5
    },
    parent
  )
  const fill = i < HITS ? sc.el('circle', { cx, cy: Y, fill: BLUE, r: 15.25 }, parent) : null
  const spin = i >= FIRST ? sc.g({}, parent) : null
  const dash = spin
    ? sc.el(
        'circle',
        {
          cx,
          cy: Y,
          fill: 'none',
          r: 19,
          stroke: APRICOT,
          'stroke-dasharray': '5 5',
          'stroke-width': 2.5
        },
        spin
      )
    : null
  return {
    cx,
    paint(now: number): void {
      grown(ring, run(now, SAID.question - 0.1 + i * 0.04, 0.5), 0.4, cx)
      if (fill) grown(fill, sprung(now, SAID.half - 0.15 + i * 0.07, 0.35, 0.6), 0.3, cx)
      if (dash && spin) {
        const p = run(now, SAID.datum - 0.2 + (i - FIRST) * 0.08, 0.7)
        grown(dash, p, 1.4, cx)
        const turn = `rotate(${move.fx(30 * (p - 1))} ${cx} ${Y})`
        move.put(spin, 'transform', turn)
      }
    }
  }
}

/**
 * The answer and its tally leave together just before the last beat.
 */
function result(sc: Scene) {
  const group = sc.g()
  const marks = TARGETS.map((_, i) => mark(sc, group, i))
  const hit = sc.text(left, Y + 54, 'WITHIN 5 CM', 'tk-label', { style: 'letter-spacing:0.12em' }, group)
  const miss = sc.text(
    marks.at(-1)!.cx + 14,
    Y + 54,
    `${MISSES} BIG MISSES`,
    'tk-label tk-end',
    {
      style: `letter-spacing:0.12em;fill:${APRICOT}`
    },
    group
  )
  const answer = sc.text(left - 3, 420, '', 'tk-fig', { style: 'font-size:64px' }, group)
  sc.el('tspan', { fill: BLUE, text: `${HITS} of ${TARGETS.length}` }, answer)
  sc.el('tspan', { text: ' gauges within 5 cm,' }, answer)
  const line = 'by satellite alone, and the four big misses help flag a wrong datum.'
  const sub = sc.text(left, 476, line, 'tk-lede', DETAIL, group)
  return {
    labels: [hit, miss],
    paint(now: number): void {
      for (const dot of marks) dot.paint(now)
      lift(hit, now, SAID.half + 0.35, 8)
      lift(miss, now, SAID.datum + 0.1, 8)
      lift(answer, now, SAID.gauges - 0.1, 14)
      lift(sub, now, SAID.satellite, 12)
      const exit = run(now, SAID.thanks - 0.5, 0.4, quadOut)
      move.alpha(group, 1 - exit)
      move.place(group, 0, -12 * exit)
    }
  }
}

/**
 * The closing words arrive letter by letter, then the lab's credit rises.
 */
function thanks(sc: Scene) {
  const title = sc.text(left - 8, 404, '', 'tk-fig', {
    style: 'font-kerning:none;font-size:212px;white-space:pre'
  })
  const chars = [...'Thank you.'].map(text => sc.el('tspan', { text }, title))
  const lab = sc.text(left, 476, 'To Dr. Baranes, her lab, and all of you.', 'tk-lede', DETAIL)
  return (now: number): void => {
    move.place(title, 0, 20 * (1 - sprung(now, SAID.thanks, 0.2, 1)))
    chars.forEach((letter, i) => move.alpha(letter, run(now, SAID.thanks + i * 0.055, 0.3, quadOut)))
    lift(lab, now, SAID.baranes - 0.2, 10)
  }
}

export const CLOSING: Slide = {
  ahead: ready,
  beats: ['Eight of seventeen', 'The site', 'Thank you'],
  cls: 'tk-closing',
  name: 'Closing',

  draw(sc) {
    const read = time.clock(RECORDING)
    const chart = sc.g()
    const heading = sc.text(left, BOARD_HEAD.kicker, 'CLOSING', 'tk-label')
    const page = sc.text(right, BOARD_HEAD.kicker, '13', 'tk-label tk-end')
    const tally = result(sc)
    const swell = coast(sc, chart, [heading, page, ...tally.labels])
    const close = thanks(sc)
    const address = site(sc)
    sc.tick(scene => {
      const clock = read(scene)
      const now = taken(clock + LEAD)
      swell(clock)
      tally.paint(now)
      close(now)
      address(now)
    })
  }
}
