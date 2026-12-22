/**
 * Slide 1, the opening, as a nautical chart: a double neatline round the
 * frame, a banner across its top holding the title and the team, and under it
 * the coast with its gauges, where pass 313 flies over them on the question as
 * the banner floats up into a strip. Every part is drawn from the milliseconds
 * the slide's recording has reached.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import authors  from '../../../../.vitepress/lib/rendered/authors.json' with { type: 'json' }
import measured from '../../../../.vitepress/lib/rendered/title.json' with { type: 'json' }
import type { Scene, Slide }       from '../../beats/scene.ts'
import { PORTRAITS, type Speaker } from '../../corner/portraits.ts'
import { TITLE }                   from '../../stage/defs.ts'
import { opacityOf, ramp }         from '../../stage/svg.ts'
import { chart }                   from './opening-chart.ts'
import { glide, inOut, since, spring } from './opening-motion.ts'
import { RECORDING, SAID }             from './opening-said.ts'
import { clock }                       from './timeline.ts'

/**
 * A part's drawing at `ms` milliseconds into the slide.
 */
type Paint = (ms: number) => void

/**
 * The banner's left, right, and top, its foot while it stands whole, and its
 * foot once it has floated up into a strip.
 */
const BANNER = { float: 148, foot: 300, left: 36, right: 1564, top: 36 } as const
/**
 * The frame's outer rule and the inner one inside it.
 */
const RULES = [
  { cls: 'tk-neat-outer', inset: 0 },
  { cls: 'tk-neat-inner', inset: 12 }
] as const
/**
 * The title's left edge and width on the banner, the strips it rises in, and
 * the height that centers its letters, without the wave under them, on the
 * banner. In the strip it shrinks to leave 10 above and below.
 */
const WORDMARK = { left: 80, strips: 7, wide: 760 } as const
const SCALE = WORDMARK.wide / measured.view[0]!
const LETTERS = ((measured.ink.y0 + measured.ink.y1) / 2) * SCALE
const STANDING = (BANNER.top + BANNER.foot) / 2 - LETTERS
const SHRUNK = (BANNER.float - BANNER.top - 20) / (measured.view[1]! * SCALE)
const RAISED = (BANNER.top + BANNER.float) / 2 - LETTERS * SHRUNK
/**
 * The team's column on the standing banner, and the row its portraits glide to
 * at the strip's right.
 */
const TEAM = { end: 1430, gap: 12, left: 1180, pitch: 46, portrait: 40 } as const
const COLUMN =
  (BANNER.top + BANNER.foot) / 2 - (17 + 16 + 3 * TEAM.portrait + 2 * (TEAM.pitch - TEAM.portrait)) / 2
/**
 * The rings sent out behind the title's letters: when each leaves, how far it
 * reaches, and its opacity as it leaves.
 */
const RINGS = [
  [760, 200, 0.5],
  [840, 260, 0.5],
  [920, 320, 0.5],
  [1000, 560, 0.9]
] as const
/**
 * The quote's left edge, its first baseline, the lines' pitch, and its lines.
 */
const QUOTE = {
  left : 152,
  pitch: 90,
  rows : ['Could SWOT one day', 'stand in for', 'the survey at', 'a new gauge?'],
  top  : 290
} as const

const frameD = (inset: number): string => `M${24 + inset} ${24 + inset}H${1576 - inset}V${876 - inset}H${24 + inset}Z`

/**
 * A path as a pen draws it, to the share of its length given. The finished
 * path carries no dashes.
 */
function inked(path: SVGPathElement): (share: number) => void {
  path.setAttribute('pathLength', '1')
  return share => {
    path.style.strokeDasharray = share < 1 ? '1' : ''
    path.style.strokeDashoffset = share < 1 ? String(1 - share) : ''
  }
}

/**
 * Fades `part` in while lifting it `dy` into place, from `from` milliseconds.
 */
function rise(part: SVGElement, ms: number, from: number, dy: number): void {
  const share = glide(since(ms, from, 700))
  part.style.opacity = opacityOf(share)
  part.setAttribute('transform', `translate(0 ${((1 - share) * dy).toFixed(1)})`)
}

/**
 * The neatlines, inked as the slide opens, and the scale ladder between them.
 */
function neatlines(sc: Scene): Paint {
  const rules = RULES.map(({ cls, inset }) => inked(sc.el('path', { class: `tk-neat ${cls}`, d: frameD(inset) })))
  const corners = [
    [30, 30],
    [1570, 30],
    [1570, 870],
    [30, 870]
  ] as const
  const ladder = sc.g()
  sc.el(
    'path',
    {
      class: 'tk-ladder',
      d: corners
        .map(([x, y], index) => {
          const [nx, ny] = corners[(index + 1) % corners.length]!
          return `M${x} ${y}L${nx} ${ny}`
        })
        .join('')
    },
    ladder
  )
  for (const [x, y] of corners)
    sc.el('rect', { class: 'tk-ladder-corner', height: 12, width: 12, x: x - 6, y: y - 6 }, ladder)
  return ms => {
    const share = glide(since(ms, 0, 1400))
    for (const rule of rules) rule(share)
    ladder.style.opacity = opacityOf(glide(since(ms, 300, 900)))
  }
}

/**
 * One of the quote's marks, turned from `turn` degrees and grown into place by
 * a spring released at `from` milliseconds, about the glyph's middle, `aside`
 * from its anchor.
 */
function quoteMark(sc: Scene, glyph: string, cls: string, [x, y]: [number, number], turn: number, aside: number) {
  const mark = sc.text(x, y, glyph, cls)
  const paint = (ms: number, from: number): void => {
    const share = spring(ms - from, 0.35, 800)
    const [cx, cy] = [Number(mark.getAttribute('x')) + aside, y - 100]
    mark.style.opacity = opacityOf(clamp(share))
    mark.setAttribute(
      'transform',
      `translate(${cx} ${cy}) rotate(${turn * (1 - share)}) scale(${lerp(0.4, 1, share)}) translate(${-cx} ${-cy})`
    )
  }
  return { mark, paint }
}

/**
 * The quote on the land, each word arriving as it is asked, its two marks
 * springing in before the first word and after the last.
 */
function quote(sc: Scene): Paint {
  const rows = QUOTE.rows.map((_, index) =>
    sc.text(QUOTE.left, QUOTE.top + index * QUOTE.pitch, '', 'tk-quote tk-halo')
  )
  const words = QUOTE.rows.flatMap((row, index) =>
    row.split(' ').map((word, place) => sc.el('tspan', { text: place ? ` ${word}` : word }, rows[index]!))
  )
  const could = SAID.quote[0] * 1000
  // Each word follows the one before it by 60 ms at least
  const shown = SAID.quote.reduce<number[]>(
    (times, second) => [...times, Math.max((times.at(-1) ?? could - 200) + 60, second * 1000)],
    []
  )
  const open = quoteMark(sc, '“', 'tk-quote-mark tk-end tk-halo', [QUOTE.left - 12, QUOTE.top + 52], -70, -36)
  const last = rows.at(-1)!
  const close = quoteMark(
    sc,
    '”',
    'tk-quote-mark tk-halo',
    [QUOTE.left + 428, QUOTE.top + 3 * QUOTE.pitch + 92],
    70,
    36
  )
  const fit = (): void => {
    close.mark.setAttribute('x', (QUOTE.left + last.getComputedTextLength() + 14).toFixed(1))
  }
  void document.fonts?.ready.then(fit)

  return ms => {
    words.forEach((word, index) => {
      const share = 1 - (1 - since(ms, shown[index]!, 260)) ** 2
      word.style.fillOpacity = word.style.strokeOpacity = opacityOf(share)
    })
    words[1]!.classList.toggle('tk-op-swot-word', ms >= shown[1]!)
    words[8]!.classList.toggle('tk-op-survey-word', ms >= shown[8]!)
    open.paint(ms, could - 500)
    fit()
    close.paint(ms, shown.at(-1)! + 200)
  }
}

/**
 * The partner's credit under the quote, a line at a time on her name.
 */
function credit(sc: Scene): Paint {
  const rows = [
    sc.text(QUOTE.left, 690, 'IN PARTNERSHIP WITH', 'tk-label tk-partner-label tk-halo'),
    sc.text(QUOTE.left, 736, 'Dr. Hannah Baranes', 'tk-partner tk-halo'),
    sc.text(QUOTE.left, 774, 'Gulf of Maine Research Institute', 'tk-partner tk-partner-lab tk-halo')
  ]
  return ms => {
    rows.forEach((row, index) => rise(row, ms, SAID.baranes * 1000 - 200 + index * 160, 14))
  }
}

/**
 * One speaker's portrait in a ring beside their name, inside a group that
 * places it and a body that brings it in.
 */
function byline(sc: Scene, name: string, parent: Element) {
  const [given, family] = name.split(' ') as [string, string]
  const speaker = given.toLowerCase() as Speaker
  const group = sc.g({}, parent)
  const body = sc.g({}, group)
  const R = TEAM.portrait / 2
  const clip = sc.id('face')
  sc.el('circle', { cx: R, cy: R, r: R }, sc.el('clipPath', { id: clip }, sc.defs))
  sc.el(
    'image',
    {
      'clip-path': `url(#${clip})`,
      height: TEAM.portrait,
      href: PORTRAITS[speaker],
      preserveAspectRatio: 'xMidYMid slice',
      width: TEAM.portrait
    },
    body
  )
  sc.el('circle', { class: 'tk-byline-ring', cx: R, cy: R, r: R }, body)
  const halo = speaker === 'emma' ? sc.el('circle', { class: 'tk-op-halo', cx: R, cy: R, r: 23.5 }, body) : null
  const words = sc.text(TEAM.portrait + 14, 30, '', 'tk-byline-name', {}, body)
  sc.el('tspan', { class: 'tk-given', text: given }, words)
  sc.el('tspan', { class: 'tk-family', dx: 9, text: family }, words)
  return { body, group, halo, speaker, words }
}

/**
 * The team's column, each speaker arriving on their name, and its portraits
 * gliding into a row as the banner floats, `f` of the way up.
 */
function team(sc: Scene, parent: Element): (ms: number, f: number) => void {
  const cap = sc.g({}, parent)
  const rule = sc.el(
    'path',
    { class: 'tk-band-rule-up', d: `M${TEAM.left - 44} ${COLUMN}V${COLUMN + 33 + 2 * TEAM.pitch + TEAM.portrait}` },
    cap
  )
  const made = sc.text(TEAM.left, COLUMN + 17, 'MADE BY', 'tk-label tk-band-label', {}, cap)
  const faces = authors.map(author => byline(sc, author.name, parent))
  const pitch = TEAM.portrait + TEAM.gap
  const start = TEAM.end - faces.length * pitch + TEAM.gap
  const up = (BANNER.top + BANNER.float) / 2 - TEAM.portrait / 2

  return (ms, f) => {
    rule.style.opacity = opacityOf(glide(since(ms, SAID.tidemark * 1000 + 200, 700)))
    rise(made, ms, SAID.kaylee * 1000 - 300, 12)
    cap.style.opacity = opacityOf(1 - clamp(f * 2.5))
    faces.forEach(({ body, group, halo, speaker, words }, index) => {
      const from = SAID[speaker] * 1000
      const share = spring(ms - from, 0.2, 700)
      body.style.opacity = opacityOf(clamp(share))
      body.setAttribute('transform', `translate(${((1 - share) * 60).toFixed(1)} 0)`)
      if (halo) halo.style.opacity = opacityOf(glide(since(ms, from, 300)))
      // The names are gone before the portraits move, so none crosses another
      words.style.opacity = opacityOf(1 - clamp(f / 0.12))
      const g = glide(clamp(((f - 0.12) / 0.88) * 1.25 - index * 0.1))
      const x = lerp(TEAM.left, start + index * pitch, g)
      const y = lerp(COLUMN + 33 + index * TEAM.pitch, up, g)
      group.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
    })
  }
}

/**
 * A light crossing the banner every seven seconds and the rings sent out from
 * the title's middle, both held inside the banner, whose foot they follow.
 */
function glints(sc: Scene, parent: Element): (ms: number, height: number) => void {
  const id = sc.id('band')
  const held = sc.el(
    'rect',
    { width: BANNER.right - BANNER.left, x: BANNER.left, y: BANNER.top },
    sc.el('clipPath', { id }, sc.defs)
  )
  const group = sc.g({ 'clip-path': `url(#${id})` }, parent)
  const light = ramp(
    'linearGradient',
    { gradientUnits: 'objectBoundingBox', id: sc.id('sheen'), x1: 0, x2: 1, y1: 0, y2: 0 },
    [
      [0, 0, 'tk-op-sheen'],
      [0.5, 0.16, 'tk-op-sheen'],
      [1, 0, 'tk-op-sheen']
    ],
    sc.defs
  )
  const sheen = sc.el(
    'rect',
    { fill: `url(#${light.id})`, height: BANNER.foot + 40, transform: 'skewX(-18)', width: 360, y: 0 },
    group
  )
  const rings = RINGS.map(([from, reach, peak]) => ({
    from,
    peak,
    reach,
    ring: sc.el(
      'ellipse',
      { class: 'tk-op-ripple', cx: WORDMARK.left + WORDMARK.wide / 2, cy: (BANNER.top + BANNER.foot) / 2 },
      group
    )
  }))

  return (ms, height) => {
    held.setAttribute('height', String(height))
    sheen.setAttribute('x', (-360 + ((ms % 7000) / 7000) * 2400).toFixed(1))
    for (const { from, peak, reach, ring } of rings) {
      const v = 1 - (1 - since(ms, from, 560)) ** 3
      ring.setAttribute('rx', lerp(40, reach, v).toFixed(1))
      ring.setAttribute('ry', lerp(14, (reach * 170) / 560, v).toFixed(1))
      ring.style.strokeWidth = lerp(4, 1, v).toFixed(2)
      ring.style.opacity = v > 0 && v < 1 ? opacityOf(peak * (1 - v)) : '0'
    }
  }
}

/**
 * The title on the banner, cut into strips that rise one after another.
 */
function wordmark(sc: Scene, parent: Element): { mark: SVGGElement; paint: Paint } {
  const mark = sc.g({ class: 'tk-band-mark' }, parent)
  const wide = WORDMARK.wide / WORDMARK.strips
  const depth = BANNER.foot - BANNER.top
  const strips = Array.from({ length: WORDMARK.strips }, (_, index) => {
    const id = sc.id('strip')
    sc.el(
      'rect',
      { height: depth, width: wide + 2, x: WORDMARK.left + index * wide - 1, y: BANNER.top },
      sc.el('clipPath', { id }, sc.defs)
    )
    const strip = sc.g({}, sc.g({ 'clip-path': `url(#${id})` }, mark))
    sc.el(
      'use',
      {
        height: measured.view[1]!,
        href: `#${TITLE}`,
        transform: `translate(${WORDMARK.left} ${STANDING}) scale(${SCALE})`,
        width: measured.view[0]!
      },
      sc.g({ class: 'tk-wordmark' }, strip)
    )
    return strip
  })
  const paint = (ms: number): void => {
    strips.forEach((strip, index) => {
      const share = spring(ms - 600 - index * 80, 0.16, 900)
      strip.setAttribute('transform', `translate(0 ${((1 - share) * depth * 0.9).toFixed(1)})`)
    })
  }
  return { mark, paint }
}

/**
 * The banner: the title and the team's column, and the float that takes them
 * up into a strip on the question.
 */
function banner(sc: Scene): Paint {
  const group = sc.g()
  const rect = sc.el(
    'rect',
    { class: 'tk-band', width: BANNER.right - BANNER.left, x: BANNER.left, y: BANNER.top },
    group
  )
  const rule = sc.el('path', { class: 'tk-band-rule', d: `M${BANNER.left} ${BANNER.foot}H${BANNER.right}` }, group)
  const ruled = inked(rule)
  const lit = glints(sc, group)
  const title = wordmark(sc, group)
  const kicker = sc.text(WORDMARK.left, BANNER.top + 52, 'OPENING', 'tk-label tk-band-label', {}, group)
  const named = team(sc, group)
  const number = sc.text(BANNER.right - 44, BANNER.top + 52, '01', 'tk-label tk-end tk-band-label', {}, group)

  return ms => {
    const f = inOut(since(ms, SAID.question * 1000 - 700, 1300))
    const foot = lerp(BANNER.foot, BANNER.float, f)
    rect.setAttribute('height', String(foot - BANNER.top))
    rect.style.opacity = opacityOf(since(ms, 100, 500))
    ruled(glide(since(ms, 100, 1100)))
    rule.setAttribute('transform', `translate(0 ${foot - BANNER.foot})`)
    lit(ms, foot - BANNER.top)
    title.paint(ms)
    const k = lerp(1, SHRUNK, f)
    const top = lerp(STANDING, RAISED, f)
    title.mark.setAttribute(
      'transform',
      `translate(${WORDMARK.left * (1 - k)} ${top - STANDING * k}) scale(${k})`
    )
    kicker.style.opacity = opacityOf(1 - clamp(f * 2.5))
    named(ms, f)
    number.setAttribute('transform', `translate(0 ${f * 12})`)
  }
}

/**
 * Slide 1, the opening, in its three beats: the title and the team, the
 * partner and the gauges, and the question with the pass over the coast.
 */
export const OPENING: Slide = {
  beats: ['The team', 'The partner', 'The question'],
  cls: 'tk-chart-opening',
  name: 'Opening',

  draw(sc) {
    const parts = [chart(sc), quote(sc), credit(sc), banner(sc), neatlines(sc)]
    const now = clock(RECORDING)
    let drawn = -1
    sc.tick(s => {
      const ms = Math.max(0, now(s) * 1000)
      if (ms === drawn) return
      drawn = ms
      for (const paint of parts) paint(ms)
    })
  }
}
