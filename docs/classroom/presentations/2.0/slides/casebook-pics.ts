/**
 * Slide 10's pictograms: one piece for each line a case says, drawn in a band
 * 460 across and 110 high, and the small drawing each case wears on its card.
 */
import type { Scene } from '../../beats/scene.ts'
import { HUE, badge, dimension, filled, label, placed, sine, stroke, target } from './casebook-icons.ts'

/**
 * One piece, drawn into a group of its own.
 */
export type Piece = (sc: Scene, g: SVGGElement) => void

const INK = 'stroke:var(--tm-ink)'
const QUIET = 'stroke:color-mix(in srgb, var(--tm-ink) 35%, transparent)'
const APR = 'stroke:var(--tm-apricot-shown)'
const TOR = 'stroke:var(--cb-toronto)'
const IN = [
  [8, 80],
  [16, 70],
  [24, 66],
  [33, 57],
  [41, 50],
  [50, 44],
  [58, 35],
  [66, 30],
  [75, 20],
  [82, 13]
] as const
const OUT = [
  [10, 30],
  [20, 72],
  [30, 48],
  [38, 18],
  [46, 64],
  [55, 36],
  [62, 80],
  [70, 26],
  [78, 58],
  [84, 42]
] as const
const GREY = 'fill:color-mix(in srgb, var(--tm-ink) 12%, var(--tm-page))'

/**
 * A run of gauge readings held flat quarter on quarter at height `y`.
 */
function flat(sc: Scene, g: SVGGElement, y: number): void {
  target(sc, g, 16, y, 10)
  stroke(sc, g, `M34 ${y}H270`, APR, 3.5)
  const style = 'fill:var(--tm-apricot-shown)'
  for (const x of [80, 140, 200, 260]) sc.el('circle', { cx: x, cy: y, r: 5, style }, g)
}

/**
 * The calendar page the day stands on.
 */
function calendar(sc: Scene, g: SVGGElement): void {
  sc.el(
    'rect',
    { height: 102, rx: 8, style: 'fill:var(--tm-page);stroke:var(--tm-ink);stroke-width:2', width: 92, x: 0, y: 4 },
    g
  )
  filled(sc, g, 'M0 30V12Q0 4 8 4H84Q92 4 92 12V30Z', 'fill:var(--tm-apricot-shown)')
  label(sc, 46, 24, 'OCT', { anchor: 'middle', hue: HUE.page, size: 18 }, g)
  sc.text(46, 76, '20', 'tk-fig-s', { style: 'font-size:40px', 'text-anchor': 'middle' }, g)
  label(sc, 46, 98, '2025', { anchor: 'middle', hue: HUE.quiet, size: 16 }, g)
}

/**
 * Two scatters, SWOT's record against every other gauge's and against the
 * brook's.
 */
function scatters(sc: Scene, g: SVGGElement): void {
  for (const [x0, points, hue] of [
    [0, IN, 'cb-toronto'],
    [104, OUT, 'tm-apricot-shown']
  ] as const) {
    sc.el(
      'rect',
      {
        height: 88,
        rx: 6,
        style: 'fill:none;stroke:color-mix(in srgb, var(--tm-ink) 30%, transparent);stroke-width:1.5',
        width: 92,
        x: x0,
        y: 2
      },
      g
    )
    for (const [x, y] of points) sc.el('circle', { cx: x0 + x + 2, cy: y + 2, r: 4.5, style: `fill:var(--${hue})` }, g)
  }
  label(sc, 46, 110, '0.97', { anchor: 'middle', hue: HUE.toronto, size: 18 }, g)
  label(sc, 150, 110, '0.29', { anchor: 'middle', hue: HUE.apricot, size: 18 }, g)
}

/**
 * The culvert under the street with the gauge in it.
 */
function culvert(sc: Scene, g: SVGGElement): void {
  sc.el('rect', { height: 11, rx: 3, style: 'fill:var(--tm-ink);opacity:.72', width: 116, x: 222, y: 12 }, g)
  filled(
    sc,
    g,
    'M232 104V23H328V104H306V66A26 26 0 0 0 254 66V104Z',
    `${GREY};stroke:var(--tm-ink);stroke-width:2;stroke-linejoin:round`
  )
  sc.el(
    'rect',
    { height: 12, style: 'fill:color-mix(in srgb, var(--cb-toronto) 45%, transparent)', width: 48, x: 256, y: 92 },
    g
  )
  placed(sc, g, 'gauge', 280, 80)
}

/**
 * The harbor SWOT looks at.
 */
function harbor(sc: Scene, g: SVGGElement): void {
  const wave = sine(362, 460, 84, 3, 4, (2 * Math.PI) / 32)
  filled(sc, g, `${wave}V106H362Z`, 'fill:color-mix(in srgb, var(--cb-toronto) 30%, transparent)')
  stroke(sc, g, wave, TOR, 3)
  stroke(sc, g, 'M398 42L384 74M424 42L438 74', TOR, 2, { 'stroke-dasharray': '3 5' })
  placed(sc, g, 'swot', 411, 30, 1.2)
}

/**
 * The paper the day has no record on.
 */
function record(sc: Scene, g: SVGGElement): void {
  filled(
    sc,
    g,
    'M118 6H170L190 26V106H118Z',
    'fill:var(--tm-page);stroke:var(--tm-ink);stroke-width:2;stroke-linejoin:round'
  )
  stroke(sc, g, 'M170 6V26H190', INK, 2)
  sc.text(154, 88, '?', 'tk-fig-s', { style: 'font-size:56px;fill:var(--tm-quiet)', 'text-anchor': 'middle' }, g)
}

/**
 * The gauge's step down and SWOT's step up on one day.
 */
function stepped(sc: Scene, g: SVGGElement): void {
  stroke(sc, g, 'M340 0V110', QUIET, 2, { 'stroke-dasharray': '4 6' })
  stroke(sc, g, 'M224 40H340V88H456', APR, 4)
  stroke(sc, g, 'M224 64H340V18H456', TOR, 4)
  target(sc, g, 236, 40, 8)
  placed(sc, g, 'swot', 448, 18, 0.9)
}

/**
 * The bars of the rerun against the jump, named, not numbered.
 */
function bars(sc: Scene, g: SVGGElement): void {
  label(sc, 196, 44, 'JUMP', { anchor: 'end', hue: HUE.quiet, size: 20 }, g)
  sc.el(
    'rect',
    { height: 22, rx: 3, style: 'fill:color-mix(in srgb, var(--tm-ink) 22%, transparent)', width: 250, x: 206, y: 26 },
    g
  )
  label(sc, 196, 90, 'RERUN', { anchor: 'end', ink: true, size: 20 }, g)
  sc.el('rect', { height: 22, rx: 1.5, style: 'fill:var(--tm-ink)', width: (250 * 1.6) / 40.2, x: 206, y: 72 }, g)
}

/**
 * Each case's pictograms, one piece for each line it says: the cover, the
 * four cases, processing, and Stonington again.
 */
export const PICS: readonly (readonly Piece[])[] = [
  [
    (sc, g) => {
      for (let i = 0; i < 4; i++) {
        placed(sc, g, 'gauge', 26 + i * 60, 62, 2.1)
        badge(sc, g, 44 + i * 60, 32, false)
      }
    },
    (sc, g) => {
      stroke(sc, g, 'M262 22V100', QUIET, 2)
      placed(sc, g, 'swot', 350, 58, 1.7)
      badge(sc, g, 396, 34, true)
    }
  ],
  [
    (sc, g) => {
      stroke(sc, g, 'M0 102H320', QUIET, 2)
      stroke(sc, g, 'M60 102V36', INK, 3.5)
      target(sc, g, 60, 22)
      stroke(sc, g, 'M80 22H320', APR, 3, { 'stroke-dasharray': '9 7' })
    },
    (sc, g) => {
      placed(sc, g, 'station', 250, 84, 1.7)
      const d = dimension(196, 26, 98)
      stroke(sc, g, d.line, INK, 2.4)
      filled(sc, g, d.heads, 'fill:var(--tm-ink)')
    }
  ],
  [
    (sc, g) => flat(sc, g, 30),
    (sc, g) => flat(sc, g, 80),
    (sc, g) => {
      placed(sc, g, 'swot', 340, 40, 1.3)
      stroke(sc, g, 'M380 34q6 -6 12 0t12 0M380 46q6 -6 12 0t12 0', INK, 2.6)
      target(sc, g, 436, 40, 11)
      label(sc, 392, 100, '5 CM', { anchor: 'middle', ink: true, size: 20 }, g)
    }
  ],
  [calendar, record, stepped],
  [scatters, culvert, harbor],
  [
    (sc, g) => {
      placed(sc, g, 'swot', 54, 54, 1.4)
      stroke(sc, g, 'M14 46A42 42 0 0 1 84 22M94 62A42 42 0 0 1 24 86', TOR, 2.6)
      filled(sc, g, 'M90 14L86 30L76 20ZM18 94L22 78L32 88Z', 'fill:var(--cb-toronto)')
    },
    bars
  ],
  [
    (sc, g) => {
      for (let i = 0; i < 5; i++) {
        sc.el(
          'rect',
          {
            height: 14 * (i + 1),
            rx: 3,
            style: i < 2 ? 'fill:var(--tm-ink)' : `fill:none;${QUIET};stroke-width:2`,
            width: 18,
            x: i * 26,
            y: 86 - 14 * (i + 1)
          },
          g
        )
      }
      label(sc, 62, 108, 'LAB', { anchor: 'middle', hue: HUE.quiet, size: 18 }, g)
    },
    (sc, g) => {
      stroke(sc, g, 'M262 22V100', QUIET, 2)
      placed(sc, g, 'swot', 340, 28, 1.4)
      stroke(sc, g, 'M340 44V70', TOR, 2.4, { 'stroke-dasharray': '3 5' })
      target(sc, g, 340, 84, 12)
      badge(sc, g, 386, 20, true)
      badge(sc, g, 364, 70, false, 9)
    }
  ]
]

/**
 * The drawing on each case's card, in a 56 by 56 square.
 */
export const GLYPHS: readonly Piece[] = [
  (sc, g) => {
    stroke(sc, g, 'M4 52H52', QUIET, 1.5)
    stroke(sc, g, 'M16 52V18', INK, 2.5)
    target(sc, g, 16, 12, 6)
    placed(sc, g, 'station', 42, 44, 0.8)
  },
  (sc, g) => {
    stroke(sc, g, 'M4 20H52M4 40H52', APR, 3)
  },
  (sc, g) => {
    stroke(sc, g, 'M4 22H28V44H52', APR, 3)
    stroke(sc, g, 'M4 34H28V10H52', TOR, 3)
  },
  (sc, g) => {
    filled(
      sc,
      g,
      'M6 54V14H50V54H40V36A12 12 0 0 0 16 36V54Z',
      `${GREY};stroke:var(--tm-ink);stroke-width:1.8;stroke-linejoin:round`
    )
    sc.el('rect', { height: 7, rx: 2, style: 'fill:var(--tm-ink);opacity:.72', width: 52, x: 2, y: 6 }, g)
  },
  (sc, g) => {
    sc.el(
      'rect',
      { height: 9, rx: 2, style: 'fill:color-mix(in srgb, var(--tm-ink) 22%, transparent)', width: 48, x: 4, y: 16 },
      g
    )
    sc.el('rect', { height: 9, style: 'fill:var(--tm-ink)', width: 3, x: 4, y: 34 }, g)
  }
]
