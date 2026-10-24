/**
 * Slide 4, What Others Measured: the studies drawn as rings around one gauge's
 * mark, each ring's radius its error to scale, so how close each came reads as
 * distance from the middle. The survey's 5 cm goal is the filled disk at the
 * middle, each study is named two to a side at the end of a leader that turns
 * level just outside the widest ring, what it measured and its statistic set
 * in chips under the name, and on the offset beat Lichtman's ring tightens to
 * its error once the gauges' offsets are removed as its chips give way to one
 * saying so.
 */
import reports from '../../../../.vitepress/lib/rendered/reported.json' with { type: 'json' }

import { dot }               from '../../../../.vitepress/lib/shared/front/cycle/marks.ts'
import * as svg              from '../../../../.vitepress/lib/shared/svg.ts'
import { cubicInOut }        from '../../../../.vitepress/lib/shared/timing.ts'
import type { Scene, Slide } from '../../beats/scene.ts'
import { BOX }               from '../../stage/schemas.ts'
import { opacityOf }         from '../../stage/svg.ts'
import { type ChipKind, type Chipping, chip, heading, step } from '../../stage/type.ts'


/**
 * A chip under a study's name: its words, its kind, and how it is drawn.
 */
type Chipped = readonly [words: string, kind: ChipKind, options?: Chipping]

/**
 * A study's ring as its frames move it: the angle its leader runs out along,
 * the dot at the ring's edge and the leader's foot on it, the figure beside
 * its name, its chips and the chip that takes their place, and the ring.
 */
interface Ring {
  angle   : number
  end     : SVGCircleElement
  figure  : SVGTSpanElement
  foot    : DOMPoint
  removed : SVGGElement | null
  ring    : SVGCircleElement
  row     : SVGGElement
}

/**
 * The side of the rings a label stands on.
 */
type Side = 'left' | 'right'

/**
 * One study's reported error, as `docs:render` writes it.
 */
type Study = (typeof reports.reported)[number]

/**
 * Each study's beat, the side its label stands on, and whether it stands in
 * the upper pair or the lower, by its key.
 */
const PLACES: Readonly<Record<string, { beat: number, half: -1 | 1, side: Side }>> = {
  fan2026      : { beat: 1, half: -1, side: 'right' },
  hay2025      : { beat: 3, half: 1, side: 'left' },
  lichtman2025 : { beat: 2, half: -1, side: 'left' },
  rong2026     : { beat: 2, half: 1, side: 'right' }
}
/**
 * The rings' middle, how many stage units a centimeter of error spans, how far
 * out every leader runs along its angle before it turns level, just outside
 * the widest ring, and how far each pair leans off level, the lower pair less
 * so the lower right label clears the corner.
 */
const TARGET = {
  cx    : 740,
  cy    : 512,
  k     : 9.6,
  leans : { [-1]: 38 * Math.PI / 180, 1: 28 * Math.PI / 180 },
  reach : 300
} as const
/**
 * Where each side's column of labels stands, just past where the leaders turn
 * level.
 */
const COLUMNS = {
  left  : TARGET.cx - TARGET.reach * Math.cos(TARGET.leans[1]) - 24,
  right : TARGET.cx + TARGET.reach * Math.cos(TARGET.leans[1]) + 24
} as const

/**
 * A figure in centimeters as the slide writes it.
 */
const centimeters = (value: number): string => `${value} cm`

/**
 * A row of `chips` under a label on `side` at `y`, running away from the
 * rings.
 */
function chipRow(sc: Scene, parent: Element, side: Side, y: number, chips: readonly Chipped[]): SVGGElement {
  const row    = sc.g({}, parent)
  const anchor = side === 'left' ? 'end' : 'start'
  let edge     = textAt(side)
  for (const [words, kind, options] of side === 'left' ? chips.toReversed() : chips) {
    const pill = chip(row, kind, edge, y + 47, words, { ...options, anchor, tall: step('spaces', 12) })
    edge      += (side === 'left' ? -1 : 1) * (pill.width + step('spaces', 6))
  }
  return row
}

/**
 * The survey's goal: the filled disk at the middle, its leader, its label, and
 * the gauge's mark on it.
 */
function goal(sc: Scene): void {
  const { cx, cy, k } = TARGET
  const group         = sc.g({ class: 'tk-goal' })
  const target        = reports.goal
  sc.el('circle', { class: 'tk-goal-disk', cx, cy, r: target.centimeters * k }, group)
  sc.el('line', {
    class : 'tk-leader',
    x1    : cx - target.centimeters * k,
    x2    : COLUMNS.left,
    y1    : cy,
    y2    : cy
  }, group)
  const { figure } = label(sc, group, 'left', cy, 'The survey’s goal', centimeters(target.centimeters), [
    [`${target.authors} ${target.year}`, 'tint', { hue: '--tr-solve', lower: true }]
  ])
  figure.classList.add('tk-is-z')
  svg.inserted(dot('anchor', [cx, cy], 8), group)
}

/**
 * A label on `side` at `y`: its words, its figure beside them, and its chips
 * under them.
 */
function label(
  sc     : Scene,
  parent : Element,
  side   : Side,
  y      : number,
  words  : string,
  value  : string,
  chips  : readonly Chipped[]
): { figure: SVGTSpanElement, row: SVGGElement } {
  const cls  = side === 'left' ? 'tk-ring-name tk-end' : 'tk-ring-name'
  const name = sc.text(textAt(side), y + 9, '', cls, {}, parent)
  svg.node('tspan', { text: words }, name)
  const figure = svg.node('tspan', { class: 'tk-ring-value', dx: 14, text: value }, name)
  return { figure, row: chipRow(sc, parent, side, y, chips) }
}

/**
 * One study's ring and label, coming in on its beat, the ring drawing round
 * and its leader running out to its label, and on the offset beat, for a study
 * that reports one, the ring tightening to its corrected error as its chips
 * give way to one saying so.
 */
function study(sc: Scene, reported: Study): void {
  const { cx, cy, k, leans, reach } = TARGET
  const { beat, half, side }        = PLACES[reported.key]!
  const group                       = sc.g()
  const ring                        = sc.el('circle', {
    class      : 'tk-ring-study',
    cx         : cx,
    cy         : cy,
    pathLength : 1,
    r          : reported.centimeters * k,
    transform  : `rotate(-90 ${cx} ${cy})`
  }, group)
  const parts = sc.g({}, group)
  const angle = side === 'left' ? Math.PI - half * leans[half] : half * leans[half]
  const ey    = cy + Math.sin(angle) * reach
  const ex    = cx + Math.cos(angle) * reach
  const foot  = sc.el('polyline', {
    class  : 'tk-leader',
    points : `${ex},${ey} ${ex},${ey} ${COLUMNS[side]},${ey}`
  }, parts).points.getItem(0)
  const end     = sc.el('circle', { class: 'tk-ring-dot', r: 5 }, parts)
  const cited   = `${reported.surname} ${reported.year}`
  const chips   = [[reported.scope, 'button'], [reported.statistic, 'tint', { hue: '--tm-link' }]] as const
  const { figure, row } = label(sc, parts, side, ey, cited, centimeters(reported.centimeters), chips)
  const removed = reported.corrected === null
    ? null
    : chipRow(sc, parts, side, ey, [['Gauge offsets removed', 'tint', { hue: '--tr-solve' }]])
  removed?.style.setProperty('opacity', '0')
  sc.at(beat, parts)
  sc.on(at => ring.classList.toggle('on', at >= beat))
  tightening(sc, reported, { angle, end, figure, foot, removed, ring, row })
}

/**
 * Where a label's words start on `side`.
 */
const textAt = (side: Side): number => COLUMNS[side] + (side === 'left' ? -12 : 12)

/**
 * A study's ring as each frame draws it at its error, the dot and the leader's
 * foot on it, and on the offset beat, for a study that reports a corrected
 * error, the ring tightening to it, its figure turning to the corrected one,
 * and its chips giving way to the one saying so.
 */
function tightening(sc: Scene, reported: Study, drawn: Ring): void {
  const { angle, end, figure, foot, removed, ring, row } = drawn
  const { cx, cy, k } = TARGET
  const tighten       = reported.corrected === null ? 0 : reported.centimeters - reported.corrected
  let [said, fade]    = ['', Number.NaN]
  sc.tick(s => {
    const back           = reported.corrected === null ? 0 : s.p(4, 1.2, 0.2, cubicInOut)
    const r              = (reported.centimeters - tighten * back) * k
    ring.r.baseVal.value = r
    end.cx.baseVal.value = foot.x = cx + Math.cos(angle) * r
    end.cy.baseVal.value = foot.y = cy + Math.sin(angle) * r
    if (reported.corrected === null || back === fade) return
    fade      = back
    const now = centimeters(back > 0.5 ? reported.corrected : reported.centimeters)
    if (now !== said) {
      figure.textContent = said = now
      figure.classList.toggle('tk-is-z', back > 0.5)
    }
    row.style.opacity      = opacityOf(1 - svg.clamp(back * 2))
    removed!.style.opacity = opacityOf(back * 2 - 1)
  })
}

/**
 * Slide 4, What Others Measured, in five beats: the survey's goal, the East
 * Coast, the Severn and more, against buoys, and the offset.
 */
export const STUDIES: Slide = {
  beats : ['The survey’s goal', 'East Coast', 'Severn and more', 'Against buoys', 'The offset'],
  cls   : 'tk-studies',
  name  : 'What Others Measured',

  draw(sc) {
    heading(sc, 'Related work', 'What others measured')
    goal(sc)
    for (const reported of reports.reported) study(sc, reported)
    const words = 'No study sets a gauge’s level from orbit.'
    sc.at(4, sc.text(BOX.left, BOX.foot, words, 'tk-lede text-ink'), 'rise')
  }
}
