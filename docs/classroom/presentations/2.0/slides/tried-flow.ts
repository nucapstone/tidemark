/**
 * Slide 11's ledger: the bar of 27 judged corrections ruled into a cell each,
 * the three ribbons carrying them to their verdicts, and each verdict with
 * the figure and tag that stand beside it.
 */
import type { Scene } from '../../beats/scene.ts'
import { HUE, pivot } from './casebook-icons.ts'
import { COL, LAY, ROWS, mix } from './tried-data.ts'
import type { Row } from './tried-data.ts'
import { SAID } from './tried-said.ts'
import * as eased from './eased.ts'
import { alpha, place, put } from './motion.ts'
import { EASE, run } from './timeline.ts'

const { bar, cell, left, ribbon, text, width } = LAY
const FLOW = 16

/**
 * A mark carried in from `dx` to the left over 0.7 s at `at`, springing into
 * place and fading in as it comes.
 */
function earned(part: SVGElement, now: number, at: number, bounce: number = 0.2, dx: number = 30): void {
  const p = eased.sprung(now, at, bounce, 0.7)
  alpha(part, p)
  place(part, -dx * (1 - p), 0)
}

/**
 * A ribbon from its cells in the bar, `a0` to `a1`, to its end `b0` to `b1`.
 */
const band = (a0: number, a1: number, b0: number, b1: number): string => {
  const m = (left + width + ribbon) / 2
  return `M${left + width} ${a0}C${m} ${a0} ${m} ${b0} ${ribbon} ${b0}V${b1}C${m} ${b1} ${m} ${a1} ${left + width} ${a1}Z`
}

/**
 * The held figure's count, 13.6 and falling as the tide slides into line,
 * which follows the figure's arrow.
 */
function held(sc: Scene, figure: SVGTextElement): SVGElement {
  sc.el('tspan', { text: '13.6 → ' }, figure)
  const count = sc.el('tspan', { text: '13.6' }, figure)
  sc.el('tspan', { text: ' cm' }, figure)
  return count
}

/**
 * When each row's figure and tag come in, in seconds on the recording.
 */
const FIGURES = [
  [SAID.seavey - 0.3, SAID.seavey + 0.2],
  [SAID.worse - 0.2, SAID.worse + 0.1],
  [SAID.partner, SAID.harbor + 0.145]
] as const

function verdictRibbon(sc: Scene, gone: SVGGElement, r: Row, a0: number) {
  const h = r.n * cell
  const b0 = r.mid - h / 2
  const clip = sc.el('clipPath', { id: sc.id('rb-' + r.key) }, sc.defs)
  const wipe = sc.el('rect', { height: 900, width: 0, x: left + width, y: 0 }, clip)
  const cut = `url(#${clip.id})`
  const ribs = sc.g({ 'clip-path': cut }, gone)
  sc.el('path', { d: band(a0, a0 + h, b0, b0 + h), style: `fill:${r.tint}` }, ribs)
  const m = (left + width + ribbon) / 2
  const lanes = Array.from({ length: r.n }, (_, i) => {
    const ya = a0 + (i + 0.5) * cell
    const yb = b0 + (i + 0.5) * cell
    return sc.el(
      'path',
      {
        d: `M${left + width} ${ya}C${m} ${ya} ${m} ${yb} ${ribbon} ${yb}`,
        fill: 'none',
        'stroke-dasharray': '11 5',
        'stroke-width': cell - 3,
        style: `stroke:${r.lane}`
      },
      ribs
    )
  })
  return { b0, cut, lanes, ribs, wipe }
}

/**
 * One verdict: its ribbon behind a clip, a lane of cells per correction, the
 * cells landing at its end, its count, its figure and tag, and its edge.
 */
function verdict(sc: Scene, gone: SVGGElement, verdicts: SVGGElement, r: Row, a0: number) {
  const { b0, cut, lanes, ribs, wipe } = verdictRibbon(sc, gone, r, a0)
  const style =
    r.key === 'open' ? 'fill:var(--tm-page);stroke:var(--tk-toronto);stroke-width:2' : 'fill:var(--tk-' + r.hue + ')'
  const cells = Array.from({ length: r.n }, (_, i) =>
    sc.el('rect', { height: cell - 2, rx: 2, style, width: 22, x: ribbon, y: b0 + i * cell + 1 }, gone)
  )
  pivot(cells)
  for (const c of cells) c.style.transformOrigin = 'left center'
  const tg = sc.g({}, verdicts)
  const label = sc.text(text, r.mid + 20, '', 'tk-fig-m', {}, sc.g({}, tg))
  const num = sc.el('tspan', { style: HUE[r.hue], text: '0' }, label)
  sc.el('tspan', { text: ' ' + r.verdict }, label)
  const vals = sc.g({}, gone)
  const ex = [
    sc.text(COL.fig, r.mid + 2, r.fig, 'tk-fig-s', { style: HUE[r.key === 'failed' ? 'apricot' : 'toronto'] }, vals),
    sc.text(COL.fig, r.mid + 38, r.tag, 'tk-label tk-is-ink', {}, vals)
  ]
  const rms = r.key === 'held' ? held(sc, ex[0]!) : null
  const edge = sc.el(
    'rect',
    {
      height: 88,
      rx: 4,
      style: `fill:${r.key === 'failed' ? 'var(--tk-apricot)' : mix(r.key === 'open' ? 45 : 100, 'var(--tk-toronto)')}`,
      width: 6,
      x: text - 16,
      y: r.mid + 6 - 44
    },
    gone
  )
  return { cells, cut, edge, ex, label, lanes, num, r, ribs, rms, tg, wipe }
}

/**
 * One verdict at `now`: its ribbon drawn, its cells flowing and landing, its
 * count, figure, tag, and edge.
 */
function settle(now: number, row: ReturnType<typeof verdict>, index: number): void {
  const { cells, cut, edge, ex, label, lanes, num, r, ribs, rms, wipe } = row
  ex.forEach((part, j) => earned(part, now, FIGURES[index]![j]!))
  if (rms) rms.textContent = (13.6 - 7.8 * run(now, SAID.seavey, 1.4, eased.quadOut)).toFixed(1)
  const drawn = run(now, r.at, 1.1, eased.quadInOut)
  wipe.setAttribute('width', ((ribbon - left - width) * drawn).toFixed(1))
  /* A ribbon drawn whole lies inside its wipe, so it needs no clip. */
  put(ribs, 'clip-path', drawn < 1 ? cut : 'none')
  const off = (-now * FLOW).toFixed(1)
  for (const lane of lanes) lane.setAttribute('stroke-dashoffset', off)
  const each = Math.max(0.6, r.n * 0.055) / r.n
  cells.forEach((c, i) => {
    const p = run(now, r.at + 0.9 + i * each, 0.38)
    alpha(c, p)
    place(c, 0, 0, p, 1)
  })
  earned(label, now, r.at + 0.9, 0.22, 24)
  num.textContent = String(Math.round(r.n * run(now, r.at + 0.9, each * r.n + 0.3, EASE.line)))
  alpha(edge, run(now, r.at + 0.8, 0.7, eased.quadInOut))
}

/**
 * The bar, its count, the kicker over them, and the three verdicts, with a
 * painter of all of them at `now`.
 */
export function ledger(sc: Scene, gone: SVGGElement, verdicts: SVGGElement) {
  const kick = sc.text(left, 230, 'SHRINKING SWOT’S PER-PASS ERROR', 'tk-label tk-is-ink')
  const head = sc.text(left, bar + 27 * cell + 44, '', 'tk-label tk-is-ink', {}, gone)
  const n27 = sc.el('tspan', { text: '0' }, head)
  sc.el('tspan', { text: ' JUDGED' }, head)
  const src = sc.g({}, gone)
  sc.el('rect', { height: 27 * cell, rx: 6, style: 'fill:var(--tk-toronto)', width, x: left, y: bar }, src)
  for (let i = 1; i < 27; i++)
    sc.el(
      'path',
      { d: `M${left} ${bar + i * cell}h${width}`, fill: 'none', 'stroke-width': 1.5, style: 'stroke:var(--tm-page)' },
      src
    )
  let a = bar
  const rows = ROWS.map(r => {
    const built = verdict(sc, gone, verdicts, r, a)
    a += r.n * cell
    return built
  })
  return {
    kick,
    rows,
    paint(now: number): void {
      const shown = run(now, SAID.shrink, 0.5)
      const out = run(now, SAID.every - 0.25, 0.45, eased.quadInOut)
      alpha(kick, shown * (1 - out))
      place(kick, 0, 10 * (1 - shown) - 10 * out)
      const up = run(now, SAID.n27, 0.5)
      alpha(head, up)
      head.setAttribute('transform', `translate(0 ${(10 * (1 - up)).toFixed(1)})`)
      n27.textContent = String(Math.round(27 * run(now, SAID.n27, 0.8)))
      rows.forEach((row, i) => settle(now, row, i))
    }
  }
}
