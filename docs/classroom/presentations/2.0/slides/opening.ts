/**
 * Slide 1, the opening, as a nautical chart: a double neatline round the
 * frame, a banner across its top holding the title and the team, and under it
 * the coast with its gauges, where pass 313 flies over the lab's gauges on the
 * question as the banner floats up into a strip.
 */
import { clamp, lerp, smoothstep } from '@tidemark/kit/drawing'

import authors from '../../../../.vitepress/lib/rendered/authors.json' with { type: 'json' }
import type { Scene, Slide } from '../../beats/scene.ts'
import { PORTRAITS, type Speaker } from '../../corner/portraits.ts'
import { titleMark } from '../../1.0/slides/ground.ts'
import * as gauges from '../../stage/gauges.ts'
import * as site from '../../stage/site.ts'

/**
 * The pass that flies over the chart.
 */
const PASS = 313
/**
 * The banner's left, right, and top, its foot while it stands whole, and its
 * foot once it has floated up into a strip.
 */
const BANNER = { float: 156, foot: 300, left: 36, right: 1564, top: 36 } as const
/**
 * The box the chart's gauges are fitted to, clear of the quote on its left.
 */
const CHART: [number, number, number, number] = [564, 203, 986, 678]
/**
 * The frame's outer rule and the inner one inside it.
 */
const RULES = [
  { cls: 'tk-neat-outer', inset: 0 },
  { cls: 'tk-neat-inner', inset: 12 }
] as const
/**
 * The title's width on the banner, and the left edge of the team's column.
 */
const TITLE = { left: 80, wide: 760 } as const
const TEAM = { left: 1180, pitch: 46, portrait: 40 } as const
/**
 * The quote's left edge, its first baseline, and the lines' pitch.
 */
const QUOTE = { left: 152, pitch: 90, top: 290 } as const

const frameD = (inset: number): string => `M${24 + inset} ${24 + inset}H${1576 - inset}V${876 - inset}H${24 + inset}Z`

/**
 * The neatlines, and the scale ladder between them, arriving on the first
 * beat.
 */
function neatlines(sc: Scene): void {
  for (const { cls, inset } of RULES) {
    sc.at(0, sc.el('path', { class: `tk-neat ${cls}`, d: frameD(inset) }), 'draw')
  }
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
  sc.at(0, ladder)
}

/**
 * The chart under the banner: the coast fitted to the gauges, each gauge
 * arriving on the second beat, and pass 313 flying over it on the third,
 * ringing each gauge its swath covers as the craft's front crosses it.
 */
function chart(sc: Scene): void {
  const ch = site.plate(sc, CHART, 40)
  const fly = site.sweep(sc, ch, PASS, site.halves(sc, ch, PASS), 0.6)
  const rings = gauges.ACTIVE.flatMap(gauge => {
    const at = ch.P(gauge)
    const mark = gauges.gaugeDot(at, gauge, ch.top, 7)
    sc.at(1, mark)
    if (!gauge.numbers.includes(PASS)) return []
    const ring = site.ringOf(at, 7, 0, ch.top)
    ring.classList.add('tk-bloom')
    return [{ along: site.along(ch, PASS, gauge), ring }]
  })
  sc.tick(s => {
    const progress = s.p(2, 4.2, 0.2, clamp)
    fly(progress)
    for (const { along, ring } of rings) ring.classList.toggle('on', progress >= along)
  })
}

/**
 * The quote on the land, a line to a row of its words, and the partner's
 * credit under it.
 */
function quote(sc: Scene): void {
  const words = sc.lines(
    QUOTE.left,
    QUOTE.top,
    ['Could SWOT one day', 'stand in for', 'the survey at', 'a new gauge?'],
    'tk-lede tk-quote tk-halo',
    QUOTE.pitch
  )
  sc.at(2, words, 'rise')
  sc.at(2, sc.text(QUOTE.left - 12, QUOTE.top + 52, '“', 'tk-quote-mark tk-end tk-halo'), 'grow')
  sc.at(2, sc.text(QUOTE.left + 428, QUOTE.top + 3 * QUOTE.pitch + 92, '”', 'tk-quote-mark tk-halo'), 'grow')
  const credit = sc.g()
  sc.text(QUOTE.left, 690, 'IN PARTNERSHIP WITH', 'tk-label tk-partner-label tk-halo', {}, credit)
  sc.text(QUOTE.left, 736, 'Dr. Hannah Baranes', 'tk-body tk-partner tk-halo', {}, credit)
  sc.text(QUOTE.left, 774, 'Gulf of Maine Research Institute', 'tk-body tk-partner tk-partner-lab tk-halo', {}, credit)
  sc.at(1, credit, 'rise')
}

/**
 * One speaker's portrait in a ring beside their name, standing at `place`.
 */
function byline(sc: Scene, name: string, parent: Element): SVGGElement {
  const [given, family] = name.split(' ') as [string, string]
  const group = sc.g({}, parent)
  const R = TEAM.portrait / 2
  const clip = sc.id('face')
  sc.el('circle', { cx: R, cy: R, r: R }, sc.el('clipPath', { id: clip }, sc.defs))
  sc.el(
    'image',
    {
      'clip-path': `url(#${clip})`,
      height: TEAM.portrait,
      href: PORTRAITS[given.toLowerCase() as Speaker],
      preserveAspectRatio: 'xMidYMid slice',
      width: TEAM.portrait
    },
    group
  )
  sc.el('circle', { class: 'tk-byline-ring', cx: R, cy: R, r: R }, group)
  const text = sc.text(TEAM.portrait + 14, 30, '', 'tk-body tk-byline-name', {}, group)
  sc.el('tspan', { class: 'tk-given', text: given }, text)
  sc.el('tspan', { class: 'tk-family', dx: 9, text: family }, text)
  return group
}

/**
 * The banner: the title in strips of the band's color, the team's column, and
 * the float that takes the banner up into a strip with the portraits in a row
 * at its right on the third beat.
 */
function banner(sc: Scene): void {
  const group = sc.g()
  const rect = sc.el(
    'rect',
    { class: 'tk-band', width: BANNER.right - BANNER.left, x: BANNER.left, y: BANNER.top },
    group
  )
  const rule = sc.el('path', { class: 'tk-band-rule', d: `M${BANNER.left} ${BANNER.foot}H${BANNER.right}` }, group)
  sc.at(0, rect, 'fade')
  sc.at(0, rule, 'draw')
  const arriving = sc.at(0, sc.g({}, group), 'rise')
  const mark = sc.g({ class: 'tk-band-mark' }, arriving)
  const base = (BANNER.top + BANNER.foot) / 2 + 40
  titleMark(TITLE.left, base, TITLE.wide, mark)
  const kicker = sc.text(TITLE.left, BANNER.top + 42, 'OPENING', 'tk-label tk-band-label', {}, group)
  const cap = sc.g({}, sc.at(0, sc.g({}, group), 'fade'))
  const top = (BANNER.top + BANNER.foot) / 2 - (17 + 16 + 3 * TEAM.portrait + 2 * (TEAM.pitch - TEAM.portrait)) / 2
  sc.el(
    'path',
    { class: 'tk-band-rule-up', d: `M${TEAM.left - 44} ${top}V${top + 33 + 2 * TEAM.pitch + TEAM.portrait}` },
    cap
  )
  sc.text(TEAM.left, top + 17, 'MADE BY', 'tk-label tk-band-label', {}, cap)
  const names = authors.map(author => author.name)
  const faces = names.map((name, index) => {
    const face = byline(sc, name, sc.at(0, sc.g({}, group), 'rise'))
    return { face, index, words: face.querySelector('text')! }
  })
  const row = (index: number): [number, number] => [
    1441 - (names.length - index) * (TEAM.portrait + 12),
    (BANNER.top + BANNER.float) / 2 - TEAM.portrait / 2
  ]
  const scaleTo = (BANNER.float - BANNER.top - 28) / ((TITLE.wide / 1023.2) * 243.8)
  sc.tick(s => {
    const f = smoothstep(s.p(2, 1.3))
    rect.setAttribute('height', String(lerp(BANNER.foot, BANNER.float, f) - BANNER.top))
    rule.setAttribute('transform', `translate(0 ${lerp(0, BANNER.float - BANNER.foot, f)})`)
    const scale = lerp(1, scaleTo, f)
    const middle = base - 47
    const rise = lerp(middle, (BANNER.top + BANNER.float) / 2 + 6, f) - scale * middle
    mark.setAttribute('transform', `translate(${TITLE.left * (1 - scale)} ${rise}) scale(${scale})`)
    kicker.style.opacity = String(1 - clamp(f * 2.5))
    cap.style.opacity = String(1 - clamp(f * 2.5))
    for (const { face, index, words } of faces) {
      const [x, y] = row(index)
      words.style.opacity = String(1 - clamp(f * 2.5))
      face.setAttribute('transform', `translate(${lerp(TEAM.left, x, f)} ${lerp(top + 33 + index * TEAM.pitch, y, f)})`)
    }
  })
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
    chart(sc)
    quote(sc)
    banner(sc)
    neatlines(sc)
  }
}
