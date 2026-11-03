import * as svg from '@tidemark/kit/drawing'

import * as bench            from './bench.ts'
import * as chips            from './chips.ts'
import * as drawn            from './drawn.ts'
import { REVEALS }           from './parts.ts'
import { type Piece, SCRIPT } from './plays.ts'
import * as rungs            from './rungs.ts'
import * as schemas          from './schemas.ts'

/**
 * The parts the drawing names on a chip.
 */
type Named = 'gauge' | 'mark' | 'navd' | 'offset' | 'onto' | 'tidal' | 'vdatum'

/**
 * The room the plate keeps at either side, in the units of the drawing.
 */
const EDGE = 16
/**
 * The rows of revealed words kept clear beneath each datum's plain words, as
 * many as the most a datum reveals.
 */
const ROOM = Math.max(...Object.values(REVEALS).map(lines => lines.length)) * rungs.LINE

/**
 * Plain words saying what the datum keyed `key` is, set clear of the lines
 * they cross at `at`, over the lines it reveals while a reader holds it, the
 * first 18 units beneath them, in the order they come in.
 */
const glossed = (key: keyof typeof REVEALS, words: string, [x, y]: svg.Point): string[] => [
  drawn.cleared(words, [x, y], 'text-13 fill-quiet'),
  ...REVEALS[key].map((line, order) =>
    drawn.revealed(key, order, [drawn.cleared(line, [x, y + 18 + order * rungs.LINE], 'text-13 fill-ink')]))
]

/**
 * One stretch of the reading's height, from `from` down to `to` beside the
 * offset's dimension, in the hue of the datum it is read from.
 */
const stretch = (x: number, from: number, to: number, hue: drawn.Hue): string =>
  svg.el('path', { class: `fill-none stroke-3 ${hue.stroke}`, d: svg.plumb(x, from, to) })

/**
 * The drawing at one layout: the bench mark at its top on two legs, one down
 * to NAVD 88 and one down to mean lower low water, the offset's dimension
 * between the datums, VDatum's band beside it, and one reading carried through
 * the offset onto NAVD 88. Every name and value sits on a chip in the hue of
 * what it names, and each part is drawn where a reader points at it, with the
 * levels each part stands at and its chips worked out once from the layout's
 * rungs and the gauge's tie.
 */
export class Told {
  readonly narrow : boolean
  readonly rungs  : rungs.Rungs
  readonly tidal  : number
  readonly tie    : schemas.Tie
  readonly #chips : Readonly<Record<Named, chips.Chipped>>
  readonly #water : number

  constructor(layout: rungs.Layout) {
    this.narrow = layout === 'narrow'
    this.rungs  = rungs.RUNGS[layout]
    this.tie    = schemas.MARKED
    this.tidal  = this.rungs.navd - this.tie.offset.meters * this.rungs.scale
    this.#chips = this.#laid()
    this.#water = this.tidal - rungs.READING * this.rungs.scale
  }

  /**
   * Lays out the chip naming each part, from the bench mark, the offset, and
   * VDatum's offset the gauge's tie carries, with the gauge's reading and the
   * offset named as the sum beneath the drawing names them on a phone.
   */
  #laid(): Readonly<Record<Named, chips.Chipped>> {
    const { narrow, tie: { mark, offset, vdatum } } = this

    const { Chipped } = chips
    const { HUES }    = drawn
    const { meters }  = schemas
    const { READING } = rungs
    return {
      gauge  : new Chipped(HUES.tidal, narrow ? 'The gauge reads' : 'The gauge', meters(READING)),
      mark   : new Chipped(HUES.mark, 'Bench mark', mark),
      navd   : new Chipped(HUES.navd, 'NAVD 88'),
      offset : new Chipped(HUES.offset, narrow ? 'Add the offset' : 'The offset', meters(offset.meters)),
      onto   : new Chipped(HUES.navd, 'On NAVD 88', meters(READING + offset.meters)),
      tidal  : new Chipped(HUES.tidal, 'Mean lower low water'),
      vdatum : new Chipped(HUES.vdatum, 'VDatum', meters(vdatum!.meters))
    }
  }

  /**
   * The level the plate opens at, closer above the bench mark on a phone.
   */
  get #top(): number {
    return this.narrow ? 72 : 12
  }

  /**
   * The level the plate closes at, beneath the lowest words the drawing sets.
   */
  get #bottom(): number {
    return Math.max(this.#vdatum[1] + chips.TALL / 2 + 10, this.#low + 40 + ROOM)
  }

  /**
   * The level the low-water line's chip stands at, on the line on a desktop
   * and beneath it on a phone, clear of the legs' feet.
   */
  get #low(): number {
    return this.narrow ? this.tidal + 24 : this.tidal
  }

  /**
   * Where the column just past the bench mark's right leg begins, which the
   * water starts from and a phone sets the legs' heights and NAVD 88's plain
   * words in.
   */
  get #beside(): number {
    return this.rungs.mark[0] + bench.RADIUS + 16
  }

  /**
   * The whole drawing.
   */
  get drawn(): string {
    const { tie } = this
    const top     = this.#top
    return drawn.plate(
      [0, top, this.rungs.width, this.#bottom - top],
      `Bench mark ${tie.mark}, NAVD 88, and mean lower low water at ${tie.name}`,
      [...this.#zeros, this.#standing, this.#gap, this.#modeled, this.#reads]
    )
  }

  /**
   * The middle of the sum's `row` beneath the drawing on a phone, the gauge's
   * reading first, the offset, and the reading on NAVD 88, beneath the room
   * the datums' revealed words keep clear.
   */
  #row(row: number): number {
    return this.tidal + ROOM + 96 + (chips.TALL + 10) * row
  }

  /**
   * Where VDatum's chip stands, beneath the band on a desktop and at the foot
   * of the sum on a phone.
   */
  get #vdatum(): svg.Point {
    const { narrow, tidal } = this
    return narrow ? [this.rungs.width - EDGE, this.#row(3)] : [this.rungs.vdatum, tidal + 22 + chips.TALL / 2]
  }

  /**
   * The two datums, each a part a reader points at, as a dashed line across
   * the plate under its chip and what it is in plain words, NAVD 88 first.
   */
  get #zeros(): string[] {
    const { narrow, rungs: { dimension, navd }, tidal } = this
    const low  = this.#low
    const line = (y: number, hue: drawn.Hue): string => svg.el('path', {
      class : `fill-none stroke-1.25 dash-datum ${hue.stroke}`,
      d     : svg.level(y, EDGE, this.rungs.width - EDGE)
    })
    return [
      this.#pointing('navd', [
        line(navd, drawn.HUES.navd),
        this.#chips.navd.at(narrow ? [dimension - 14, navd] : [EDGE, navd], narrow ? 'end' : 'start'),
        ...glossed(
          'navd',
          'The land survey’s national zero',
          narrow ? [this.#beside, navd + 26] : [EDGE, navd + 30]
        )
      ]),
      this.#pointing('tidal', [
        line(tidal, drawn.HUES.tidal),
        this.#chips.tidal.at([EDGE, low]),
        ...glossed('tidal', 'The low-water line the tide gauge counts from', [EDGE, low + 30])
      ])
    ]
  }

  /**
   * The bench mark on its two legs, one at either edge of its disk, broken
   * where the meters above the drawing are left out, with the height each leg
   * stands for beside it, the leg down to NAVD 88 first.
   */
  get #standing(): string {
    const { narrow, rungs: { mark, navd }, tidal } = this
    const [left, right] = [mark[0] - bench.RADIUS, mark[0] + bench.RADIUS]
    const broken        = mark[1] + 58
    return this.#pointing('mark', [
      bench.leg(left, mark[1] + 16, navd, drawn.HUES.navd.stroke, broken),
      bench.leg(right, mark[1] + 16, tidal, drawn.HUES.tidal.stroke, broken),
      bench.cut(left - 12, right + 12, broken),
      ...bench.disk(mark),
      this.#chips.mark.at([mark[0] + 26, mark[1]]),
      drawn.said(
        'Its height on NAVD 88',
        narrow ? [this.#beside, navd - 24] : [left - 12, navd - 32],
        'text-14 fill-ink',
        narrow ? 'start' : 'end'
      ),
      drawn.said(
        'Its height above low water',
        narrow ? [this.#beside, navd + 46 + 2 * ROOM] : [right + 12, navd + 28],
        'text-14 fill-ink'
      )
    ])
  }

  /**
   * The offset's dimension between the datums under its chip, which stands
   * beside the dimension, or in the worked sum beneath the drawing where the
   * column runs narrow.
   */
  get #gap(): string {
    const { narrow, rungs: { dimension, navd }, tidal } = this
    const middle = (this.#water + tidal) / 2
    return this.#pointing('offset', [
      svg.el('path', {
        class : `fill-none stroke-2 ${drawn.HUES.offset.stroke}`,
        d     : `${svg.plumb(dimension, navd, tidal)} M${svg.xy([dimension - 8, navd])} h16 `
              + `M${svg.xy([dimension - 8, tidal])} h16`
      }),
      narrow
        ? this.#chips.offset.at([EDGE, this.#row(1)])
        : this.#chips.offset.at([dimension - 22, middle], 'end')
    ])
  }

  /**
   * VDatum's band at the level it puts the low-water line, as tall as its
   * uncertainty, on the tinted ground VDatum's chip takes, with that level
   * drawn across it, under its chip.
   */
  get #modeled(): string {
    const { narrow, rungs: { navd, scale, vdatum: x } } = this
    const vdatum = this.tie.vdatum!
    const level  = navd - vdatum.meters * scale
    const reach  = vdatum.sigma * scale
    return this.#pointing('vdatum', [
      ...chips.tinted([x - 20, level - reach, 40, 2 * reach], drawn.HUES.vdatum),
      svg.el('path', {
        class : `fill-none stroke-2 ${drawn.HUES.vdatum.stroke}`,
        d     : svg.level(level, x - 20, x + 20)
      }),
      this.#chips.vdatum.at(this.#vdatum, narrow ? 'end' : 'middle')
    ])
  }

  /**
   * The reading carried through the offset: the water, lifted from the
   * low-water line as it plays, and its height drawn twice beside the offset's
   * dimension, from the low-water line up in its blue and from NAVD 88 down in
   * its sand, each chip set beside its own stretch, or set out beneath the
   * drawing as a sum where the column runs narrow.
   */
  get #reads(): string {
    const { narrow, rungs: { dimension, navd, scale }, tidal } = this
    const water = this.#water
    const end   = narrow ? dimension - 22 : this.rungs.width - EDGE
    const label = (key: 'gauge' | 'onto', row: number, level: number): string =>
      this.#chips[key].at(narrow ? [EDGE, this.#row(row)] : [dimension + 10, level])
    return this.#pointing('reading', [
      this.#moved('water', [svg.el('path', {
        class : 'tr-trace fill-none',
        d     : svg.trail(svg.sampled(this.#beside, end, 2, x => water + 2 * Math.sin(x / 9)))
      })], rungs.READING * scale),
      this.#moved('ontoStretch', [stretch(dimension - 12, navd, water, drawn.HUES.navd)]),
      this.#moved('gaugeStretch', [stretch(dimension - 12, water, tidal, drawn.HUES.tidal)]),
      this.#moved('gaugeLabel', [label('gauge', 0, (water + tidal) / 2)]),
      this.#moved('ontoLabel', [label('onto', 2, (navd + water) / 2)])
    ])
  }

  /**
   * The parts drawing `piece`, coming in at the step the motion plays it at,
   * where a lift rises `lift` units into place.
   */
  #moved(piece: Piece, children: readonly string[], lift = 0): string {
    const [step, move] = SCRIPT[piece]
    return drawn.moving(step, move, children, lift)
  }

  /**
   * The parts drawing the part keyed `key`, marked as the part a reader
   * points at.
   */
  #pointing(key: string, children: readonly string[]): string {
    return drawn.pointed(key, children)
  }
}
