/**
 * Slide 10's row of cards along the foot: five cards drop in empty, and as
 * each case's sheet turns, its figure lifts out of the column, shrinks into
 * its card beside the case's drawing, and the card grays once the next case
 * has settled, until Stonington's lights again for the last beat.
 */
import type { Scene } from '../../beats/scene.ts'
import { CARDS, COLUMN, OPEN, ROWS, ROW_OF } from './casebook-data.ts'
import { figureAt, grayed, pivot, place } from './casebook-icons.ts'
import { GLYPHS } from './casebook-pics.ts'
import { SAID } from './casebook-said.ts'
import { quadInOut, sprung } from './eased.ts'
import { alpha, keyed } from './motion.ts'
import { EASE, run, steps } from './timeline.ts'

const { gap, height, margin, top, width } = CARDS

/**
 * How far each figure's baseline falls under its card's center, in em, so its
 * old-style numerals center there: half the ink's ascent less its descent, as
 * measured on the loaded face.
 */
const DROP = [0.273, 0.171, 0.275, 0.355, 0.372] as const
const FIG = 26
const LANE = 770 - COLUMN.figure
/**
 * How far each drawing rises for its ink to center on its card, in stage units,
 * as measured on the drawn card.
 */
const LIFT = [0.9, 1.2, -0.55, 1.45, 0.95] as const
const DASH = 'fill:none;stroke:var(--tm-quiet);stroke-dasharray:4 4;stroke-width:1.5'

/**
 * One card: its frame, its drawing and figure in color and in gray, and the
 * dashed blanks that stand where they go until the figure lands.
 */
function card(sc: Scene, parent: Element, r: number) {
  const x = 80 + r * (width + gap)
  const frame = sc.g({}, parent)
  sc.el('rect', { class: 'tk-card', height, rx: 10, style: 'stroke-width:1.5px', width, x, y: top }, frame)
  const group = sc.g({}, frame)
  const hot = sc.g({}, group)
  const cold = sc.g({}, group)
  const dim = sc.g({ style: `${grayed(`gray-card-${r}`, sc)};opacity:.55` }, cold)
  for (const part of [hot, dim])
    GLYPHS[r]!(sc, sc.g({ transform: `translate(${x + 10} ${top + 6 - LIFT[r]!}) scale(${32 / 56})` }, part))
  const base = top + 6 + 16 + FIG * DROP[r]!
  const style = `font-size:${FIG}px;fill:var(--tm-ink)`
  const quiet = 'fill:var(--tm-quiet)!important'
  const figs = [
    figureAt(sc, hot, x + 54, base, ROWS[r]!.fig, FIG, { style }),
    figureAt(sc, cold, x + 54, base, ROWS[r]!.fig, FIG, { style: `${style};${quiet}` }, quiet)
  ]
  const blank = sc.g({}, frame)
  sc.el('rect', { height: 32, rx: 4, style: DASH, width: 32, x: x + 10, y: top + 6 }, blank)
  sc.el('path', { d: `M${x + 54} ${top + 30}h84`, style: DASH }, blank)
  pivot(frame)
  return { base, blank, cold, figs, frame, group, hot, x }
}

/**
 * A case's figure as a flyer, placed at the column's figure and moved and
 * scaled about its own baseline start.
 */
function flyer(sc: Scene, parent: Element, fig: string): SVGGElement {
  const group = sc.g({ opacity: 0 }, sc.g({ transform: `translate(76 ${COLUMN.figure})` }, parent))
  figureAt(sc, group, 0, 0, fig, 140, { style: 'font-size:140px' })
  return group
}

/**
 * The row of cards and the flyers that feed it, and a painter of both at
 * `now`.
 */
export function cards(sc: Scene) {
  const row = sc.g()
  const kept = ROWS.map((_, r) => card(sc, row, r))
  const flyers = ROWS.map(one => flyer(sc, row, one.fig))
  return {
    paint(now: number): void {
      kept.forEach((one, r) => {
        const fall = sprung(now, 0.05 + r * 0.22, 0.32, 0.76)
        const turn = ROW_OF.indexOf(r as never)
        const at = OPEN[turn + 1]!
        const home = at + 1.45
        const lit = r === 0 ? SAID.again + 0.3 : Infinity
        const cool = steps(now, 1, [
          [at + 2.65, 0.5, 0],
          [lit, 0.4, 1]
        ])
        const bump = keyed([0, 5, 0], run(now, home, 0.42, EASE.line))
        const beat = keyed([1, 1.1, 1], run(now, lit, 0.7, EASE.line))
        alpha(one.frame, fall)
        place(one.frame, 0, -60 * (1 - fall) + bump, beat)
        alpha(one.blank, 1 - run(now, at + 1.25, 0.2))
        alpha(one.group, now >= home ? 1 : 0)
        alpha(one.hot, cool)
        alpha(one.cold, 1 - cool)
        for (const fig of one.figs) alpha(fig, now >= lit ? 0 : 1)
        const fly = flyers[r]!
        const to = [one.x + 54 - 76, one.base - COLUMN.figure] as const
        const x = steps(now, 0, [
          [at, 0.45, margin - 76],
          [at + 0.75, 0.45, to[0], quadInOut]
        ])
        const y = steps(now, 0, [
          [at + 0.35, 0.4, LANE, quadInOut],
          [at + 1.2, 0.32, to[1]]
        ])
        const k = steps(now, 1, [[at, 0.45, FIG / 140]])
        place(fly, x, y, k)
        alpha(fly, now >= at && now < home ? 1 : 0)
      })
    }
  }
}
