/**
 * Slide 5's page: the lab's first plan on a level book's ruled sheet, three
 * numbered lines the lab edits in pencil. Words are struck and written in
 * under a caret, a margin note lands on a leader for each edit, and the
 * Kennebec line is scratched out whole.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { SAID } from './feedback-said.ts'
import { fx, rise } from './motion.ts'
import { type Pencil, type Stroke, type Written, SHAPE } from './pencil.ts'
import { EASE, run } from './timeline.ts'

/**
 * The plan lines' left edge, their pitch, the first baseline, and how many.
 */
const PLAN = { count: 6, left: 168, pitch: 46, top: 262 } as const

/**
 * A box's position and size.
 */
interface Box {
  height: number
  width: number
  x: number
  y: number
}

/**
 * A plan line's baseline.
 */
const baseline = (index: number): number => PLAN.top + index * PLAN.pitch

const draw = (part: SVGElement, p: number): void => {
  part.style.strokeDasharray = `${p.toFixed(4)} 2`
  part.setAttribute('opacity', p > 0.002 ? '1' : '0')
}

/**
 * The width a line of words takes, measured once the faces load.
 */
function widthOf(text: SVGTextElement): number {
  try {
    return text.getComputedTextLength()
  } catch {
    return 0
  }
}

/**
 * A plan line: its number, the words it keeps, and the words the lab strikes
 * with strokes of the pencil.
 */
function struck(
  sc: Scene,
  pencil: Pencil,
  page: Element,
  line: number,
  num: string,
  keep: string,
  cut: string,
  whole = false
) {
  const group = sc.g({ opacity: 0 }, page)
  sc.text(132, baseline(line), num, 'tk-fb-label tk-is-quiet tk-end', {}, group)
  const kept = sc.text(PLAN.left, baseline(line), keep, 'tk-fb-plan', {}, group)
  const gone = sc.text(PLAN.left, baseline(line), cut, 'tk-fb-plan', {}, group)
  const marks = Array.from({ length: whole ? 3 : 2 }, () => pencil.stroke(group))
  const info: { bx: number; end: number } = { bx: PLAN.left, end: PLAN.left }
  pencil.fit(() => {
    info.bx = keep ? Math.round(PLAN.left + widthOf(kept) + 7) : PLAN.left
    gone.setAttribute('x', String(info.bx))
    info.end = info.bx + widthOf(gone)
    const seed = line * 17
    if (whole) {
      for (const [at, dy] of [-16, -8, 0].entries()) {
        const points = SHAPE.line(info.bx, info.end, baseline(line) + dy, seed + at * 11)
        marks[at]!.shape(at % 2 ? points.toReversed() : points)
      }
    } else {
      const y = baseline(line) - 8
      marks[0]!.shape(SHAPE.line(info.bx, info.end, y, seed))
      marks[1]!.shape(SHAPE.line(info.bx, info.end, y + 6, seed + 7).toReversed())
    }
  })
  return {
    group,
    info,
    run(now: number, at: number): void {
      marks.forEach((mark, index) => mark.run(now, at + index * 0.3, 0.28))
      gone.setAttribute('opacity', fx(lerp(1, 0.45, run(now, at + 0.3, 0.5))))
    }
  }
}

/**
 * A margin note's marks: its underlines, the arrow's shaft and head.
 */
interface Margin {
  at: number
  from: () => number
  head: Stroke
  line: number
  marks: Stroke[]
  shaft: Stroke
  stop?: number
  words: Written
  x0: number
}

/**
 * The margin notes, written right-aligned at the margin on their lines, each
 * underlined twice and joined to its edit by a drawn arrow.
 */
function margin(
  pencil: Pencil,
  page: Element,
  edits: readonly { at: number; from: () => number; line: number; words: string }[]
): Margin[] {
  return edits.map(edit => ({
    ...edit,
    head: pencil.stroke(page, 2.2),
    marks: [pencil.stroke(page), pencil.stroke(page)],
    shaft: pencil.stroke(page, 2.2),
    words: pencil.write(1520, baseline(edit.line) + 2, edit.words, {
      anchor: 'end',
      cls: 'tk-hand-note',
      parent: page
    }),
    x0: 1400
  }))
}

/**
 * The chip and the swath glyph beside the last note, "no pass" for the gauges
 * the swaths miss.
 */
function noPass(sc: Scene, pencil: Pencil, page: Element, last: Margin) {
  const group = sc.g({ opacity: 0 }, page)
  const chip = sc.g({ opacity: 0 }, page)
  const width = 'NO PASS'.length * 16.8 - 2.4 + 40
  const body = sc.el('rect', { class: 'tk-fb-chip', height: 40, rx: 20, width }, chip)
  const words = sc.text(0, 0, 'NO PASS', 'tk-fb-label tk-fb-chip-words tk-mid', {}, chip)
  const swaths = [-21, 21].map(() => sc.el('rect', { class: 'tk-fb-swath-bar', height: 44, rx: 3, width: 18 }, group))
  const dots = [-13, 0, 13].map(() => sc.el('circle', { class: 'tk-fb-dot', r: 4.5 }, group))
  pencil.fit(() => {
    const left = Math.round(last.x0 - 24 - width)
    const gx = left - 46
    const cy = baseline(last.line) - 8
    body.setAttribute('x', String(left))
    body.setAttribute('y', String(cy - 20))
    words.setAttribute('x', fx(left + width / 2))
    words.setAttribute('y', fx(cy + 8.5))
    swaths.forEach((bar, index) => {
      bar.setAttribute('x', String(gx + [-21, 21][index]! - 9))
      bar.setAttribute('y', String(cy - 22))
      bar.setAttribute('transform', `rotate(-14 ${gx} ${cy})`)
    })
    dots.forEach((dot, index) => {
      dot.setAttribute('cx', String(gx))
      dot.setAttribute('cy', String(cy + [-13, 0, 13][index]!))
    })
    last.stop = gx - 44
  })
  return { chip, group }
}

/**
 * A text's box, or `fallback` before the faces load and it lays out.
 */
function boxOf(text: SVGTextElement, fallback: Box): Box {
  try {
    return text.getBBox()
  } catch {
    return fallback
  }
}

/**
 * Lays each note's marks and arrow along its edit, once the faces load.
 */
function layNotes(pencil: Pencil, notes: readonly Margin[]): void {
  pencil.fit(() => {
    for (const note of notes) {
      const box = boxOf(note.words.text, { height: 40, width: 120, x: 1400, y: baseline(note.line) - 30 })
      note.x0 = box.x
      const y = baseline(note.line) - 8
      const x1 = box.x + box.width
      note.marks[0]!.shape(SHAPE.swoosh(box.x, x1, baseline(note.line) + 9))
      note.marks[1]!.shape(SHAPE.swoosh(box.x + 10, x1 - 6, baseline(note.line) + 15, 2))
      const from = Math.round(note.from() + 18)
      const to = Math.max(from + 40, (note.stop ?? note.x0 - 14) - 4)
      note.shaft.shape(SHAPE.shaft(to, y, from, y))
      note.head.shape(SHAPE.head(from, y + 1, -1))
    }
  })
}

function ruledPage(sc: Scene) {
  const page = sc.g()
  const top = PLAN.top
  const rules = [top - 34, top - 29].map(y =>
    sc.el('path', { class: 'tk-fb-rule-book tk-fb-rule-head', d: `M80 ${y}H1520`, pathLength: 1 }, page)
  )
  const side = sc.el(
    'path',
    { class: 'tk-fb-rule-book', d: `M148 ${top - 29}V${baseline(PLAN.count - 1) + 26}`, pathLength: 1 },
    page
  )
  const title = sc.text(PLAN.left, top - 44, 'OUR FIRST PLAN', 'tk-fb-label tk-is-quiet', { opacity: 0 }, page)
  const heads = [
    sc.text(132, top - 44, 'NO.', 'tk-fb-label tk-is-quiet tk-end', { opacity: 0 }, page),
    sc.text(1520, top - 44, 'REMARKS', 'tk-fb-label tk-is-quiet tk-end', { opacity: 0 }, page)
  ]
  return {
    page,
    paint(now: number): void {
      rules.forEach((rule, index) => draw(rule, sc.carried(run(now, 0.2 + index * 0.09, 0.9, EASE.inOut))))
      draw(side, sc.carried(run(now, 0.5, 0.9, EASE.inOut)))
      rise(title, run(now, 0.4, 0.7, EASE.spring), 8)
      heads.forEach((head, index) => rise(head, run(now, 0.5 + index * 0.15, 0.7, EASE.spring), 8))
    }
  }
}

/**
 * The page and its edits. Returns the page's group and the painter that draws
 * the page and the pencil's work at `now`.
 */
export function plan(sc: Scene, pencil: Pencil): { page: SVGGElement; paint: (now: number) => void } {
  const { page, paint: paintPage } = ruledPage(sc)
  const first = struck(sc, pencil, page, 0, '1', 'Compare SWOT with each gauge’s', 'raw distances and survey records')
  const ours = pencil.write(() => first.info.bx + 2, baseline(1) + 2, 'published water level', { parent: page })
  const caret = pencil.stroke(page)
  pencil.fit(() => caret.shape(SHAPE.caret(first.info.bx - 4, baseline(0) + 4)))
  const plus = [pencil.stroke(page), pencil.stroke(page)] as const
  plus[0].shape([
    [123, baseline(2) - 9],
    [130, baseline(2) - 9.5],
    [141, baseline(2) - 10]
  ])
  plus[1].shape([
    [132, baseline(2) - 20],
    [131.5, baseline(2) - 9],
    [131, baseline(2) + 1]
  ])
  const truth = pencil.write(PLAN.left + 2, baseline(2) + 2, 'Treat NOAA and USGS gauges as truth', { parent: page })
  const second = struck(sc, pencil, page, 3, '2', 'Check against', 'the lab’s own pier gauge')
  const portland = pencil.write(() => second.info.bx + 2, baseline(4) + 2, 'Portland’s NOAA station', { parent: page })
  const caret2 = pencil.stroke(page)
  pencil.fit(() => caret2.shape(SHAPE.caret(second.info.bx - 4, baseline(3) + 4)))
  const third = struck(sc, pencil, page, 5, '3', '', 'Include the gauges far up the Kennebec', true)
  const notes = margin(pencil, page, [
    { at: SAID.either + 0.32, from: () => first.info.end, line: 0, words: 'not needed' },
    { at: SAID.datums - 0.13, from: () => PLAN.left + widthOf(truth.text), line: 2, words: 'datums fixed' },
    { at: SAID.km - 0.1, from: () => second.info.bx + widthOf(portland.text), line: 4, words: 'about 1 km away' },
    { at: SAID.kenn - 0.1, from: () => third.info.end, line: 5, words: 'left out' }
  ])
  const glyph = noPass(sc, pencil, page, notes.at(-1)!)
  layNotes(pencil, notes)
  const paint = (now: number): void => {
    paintPage(now)
    ;[first, second, third].forEach((one, index) => rise(one.group, run(now, 0.9 + index * 0.26, 0.8, EASE.spring), 10))
    first.run(now, SAID.either)
    caret.run(now, SAID.pub - 0.38, 0.22)
    ours.run(now, SAID.pub - 0.12)
    plus[0].run(now, SAID.noaa - 0.52, 0.14)
    plus[1].run(now, SAID.noaa - 0.36, 0.14)
    truth.run(now, SAID.noaa - 0.16)
    caret2.run(now, SAID.port - 0.38, 0.22)
    portland.run(now, SAID.port - 0.1)
    second.run(now, SAID.pier - 0.2)
    third.run(now, SAID.leave)
    paintNotes(now, notes, glyph)
  }
  return { page, paint }
}

/**
 * The margin notes and the no-pass chip at `now`.
 */
function paintNotes(now: number, notes: readonly Margin[], glyph: ReturnType<typeof noPass>): void {
  const slide = run(now, SAID.cover - 0.1, 0.8, EASE.spring)
  glyph.chip.setAttribute('transform', `translate(${fx(16 * (1 - slide))} 0)`)
  glyph.chip.setAttribute('opacity', fx(clamp(slide * 2)))
  rise(glyph.group, run(now, SAID.map - 0.15, 0.7, EASE.spring), 8)
  for (const note of notes) {
    note.words.run(now, note.at)
    let at = note.at + note.words.duration + 0.06
    note.marks.forEach((mark, index) => mark.run(now, at + index * 0.26, 0.3))
    at += 0.6
    note.shaft.run(now, at, 0.42)
    note.head.run(now, at + 0.44, 0.16)
  }
}
