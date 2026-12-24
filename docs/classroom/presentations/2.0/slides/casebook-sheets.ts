/**
 * Slide 10's left column: one sheet for each case with its name, its figure,
 * its unit, and a pictogram for each line the speaker says, the pictograms of
 * a case turning gray when the next case opens and standing until a piece of
 * the next lands over their ground, and SWOT's flag under the open case.
 */
import type { Scene } from '../../beats/scene.ts'
import { COLUMN, OPEN, SHEETS, softSpring } from './casebook-data.ts'
import { HUE, ICON, figureAt, grayed, label, pivot, place, widthOf } from './casebook-icons.ts'
import { PICS } from './casebook-pics.ts'
import { SAID } from './casebook-said.ts'
import { lift, quadInOut, sprung } from './eased.ts'
import { alpha } from './motion.ts'
import { EASE, run, steps } from './timeline.ts'

type Box = readonly [number, number, number, number] | null

/**
 * The cover's pins: they stand off their place by `off` across and down until
 * "turned" draws them home, their gray copy comes over them ahead of SWOT's
 * craft, and their color leaves only as Stonington's figure lands on its card.
 */
const PINS = { bare: OPEN[1] + 1.37, gray: SAID.swot - 0.48, off: [11.25, 15] } as const

/**
 * A second before the recording, for what already stands as the slide opens.
 */
const STANDING = -1

/**
 * The second each pictogram of each case lands, the lines each case's
 * pictograms say.
 */
const SAYS = [
  [SAID.turned, SAID.swot],
  [SAID.published, SAID.bar],
  [SAID.steady, SAID.after, SAID.matches],
  [SAID.october, SAID.reason - 0.225, SAID.jump - 0.065],
  [SAID.gauge, SAID.main, SAID.harbor],
  [SAID.processing, SAID.sixteen],
  [SAID.rated, SAID.even]
] as const
const FLAG_WORDS = 'FLAGGED BY SWOT'
const FLAGS_IN = [SAID.matches + 0.2, SAID.same + 0.135, SAID.sees + 0.085, SAID.again + 0.6] as const
const FLAGS_OUT = [SAID.jonesport, SAID.lindsey, SAID.processing] as const

/**
 * When each sheet and each of its pieces comes and goes: the sheet's turn in
 * and out, each piece's landing and leaving, and its gray copy's arriving and
 * leaving.
 */
interface Timing {
  land: number[][]
  ghostIn: number[][]
  ghostOut: number[][]
  inAt: number[]
  leave: number[]
}

const meets = (a: Box, b: Box): boolean => !a || !b || (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])

/**
 * The sheets' and pieces' times, played once through the order the speaker
 * reaches them in: a gray piece leaves when the next case opens past it, or
 * as a piece lands over its ground.
 */
function schedule(boxes: readonly (readonly Box[])[]): Timing {
  const time: Timing = {
    ghostIn: SHEETS.map(() => []),
    ghostOut: SHEETS.map(() => []),
    inAt: [],
    land: SHEETS.map(() => []),
    leave: []
  }
  let standing: { box: Box; i: number; k: number; ready: number }[] = []
  SHEETS.forEach((_, k) => {
    const pos = OPEN[k]!
    const prev = k - 1
    if (prev >= 0) {
      for (const r of standing) time.ghostOut[r.k]![r.i] = Math.max(pos, r.ready)
      time.leave[prev] = pos
      standing =
        k === SHEETS.length - 1
          ? []
          : boxes[prev]!.map((box, i) => {
              time.ghostIn[prev]![i] = pos
              return { box, i, k: prev, ready: pos + 0.45 }
            })
    }
    time.inAt[k] = prev >= 0 ? pos + 0.3 : pos
    SAYS[k]!.forEach((word, i) => {
      const at = k === 0 && i === 0 ? STANDING : Math.max(word, time.inAt[k]! + 0.36)
      standing = standing.filter(r => {
        if (!meets(r.box, boxes[k]![i]!)) return true
        time.ghostOut[r.k]![r.i] = Math.max(at - 0.15, r.ready)
        return false
      })
      time.land[k]![i] = at
    })
  })
  time.ghostIn[0]![0] = PINS.gray
  return time
}

/**
 * A group's box, grown 8 each way, or none where it has no size to read.
 */
function boxOf(part: SVGGraphicsElement): Box {
  try {
    const b = part.getBBox()
    return b.width ? [b.x - 8, b.y - 8, b.x + b.width + 8, b.y + b.height + 8] : null
  } catch {
    return null
  }
}

/**
 * SWOT's flag, a Toronto pill led by the craft, in color over its gray copy.
 */
function flag(sc: Scene, parent: Element) {
  const group = sc.g({}, parent)
  const [, hot] = [{ style: `${grayed('gray-flag', sc)};opacity:.45` }, {}].map(attributes => {
    const piece = sc.g({}, sc.g(attributes, group))
    sc.el(
      'rect',
      {
        height: 42,
        rx: 21,
        style: 'fill:var(--cb-toronto)',
        width: 80 + widthOf(FLAG_WORDS.length),
        x: 80,
        y: COLUMN.flag
      },
      piece
    )
    ICON.swot(sc, sc.g({ transform: `translate(${80 + 16 + 21} ${COLUMN.flag + 21})` }, piece), 1, true)
    label(sc, 80 + 16 + 42 + 12, COLUMN.flag + 30, FLAG_WORDS, { hue: HUE.page }, piece)
    return piece
  }) as [SVGGElement, SVGGElement]
  pivot(group)
  return { group, hot }
}

function sheetsOf(sc: Scene, left: SVGGElement) {
  return SHEETS.map((sheet, k) => {
    const group = sc.g({}, left)
    const name = label(sc, 82, COLUMN.name, sheet.name, { hue: HUE.toronto }, group)
    // The handoff from slide 9 flies its own count and pins onto the cover's, which `data-cover` marks.
    const held: Record<string, string> = k === 0 ? { 'data-cover': '' } : {}
    figureAt(sc, group, 76, COLUMN.figure, sheet.fig, 140, { ...held, style: 'font-size:140px' })
    const unit = label(sc, 82, COLUMN.unit, sheet.unit, { ink: true }, group)
    const band = sc.g({ ...held, transform: `translate(82 ${COLUMN.band})` }, left)
    const style = `${grayed(`gray-sheet-${k}`, sc)};opacity:.45`
    const gray = sc.g({ style, transform: `translate(82 ${COLUMN.band})` }, left)
    const piece = (parent: SVGGElement) =>
      PICS[k]!.map(draw => {
        const part = sc.g({}, parent)
        draw(sc, part)
        return part
      })
    const lines = piece(band)
    const ghosts = piece(gray)
    pivot(lines)
    return { ghosts, group, lines, words: [name, unit] }
  })
}

/**
 * The times as read at `now`. Only the second a gray piece leaves depends on
 * the boxes, and none leaves before the second case opens, so the boxes are
 * first read then, outside the frame that builds the slide.
 */
function timed(sheets: ReturnType<typeof sheetsOf>): (now: number) => Timing {
  const early = schedule(sheets.map(({ lines }) => lines.map(() => null)))
  let read: Timing | undefined
  return now => (now < OPEN[1] ? early : (read ??= schedule(sheets.map(({ lines }) => lines.map(boxOf)))))
}

function paintSheets(sheets: ReturnType<typeof sheetsOf>, time: Timing, now: number): void {
  sheets.forEach(({ ghosts, group, lines, words }, k) => {
    const inAt = time.inAt[k]!
    const out = time.leave[k] ?? Infinity
    const cover = k === 0
    alpha(
      group,
      steps(now, cover ? 1 : 0, [
        [inAt, 0.56, 1, softSpring],
        [out, 0.28, 0, EASE.in]
      ])
    )
    // Every sheet enters from 28 to the right, the cover's count landing there from slide 9.
    place(
      group,
      steps(now, 28, [
        [inAt, 0.56, 0, softSpring],
        [out, 0.28, -28, EASE.in]
      ]),
      0
    )
    if (cover) for (const word of words) alpha(word, run(now, inAt, 0.56))
    lines.forEach((line, i) => {
      const land = time.land[k]![i]!
      const p = sprung(now, land, 0.2, 0.56)
      const pins = cover && i === 0
      alpha(line, p * steps(now, 1, [[pins ? PINS.bare : out, pins ? 0.05 : 0.4, 0]]))
      const off = pins ? 1 - run(now, SAID.turned, 0.5) : 0
      place(line, PINS.off[0] * off, PINS.off[1] * off + 12 * (1 - p), 0.9 + 0.1 * p)
      alpha(
        ghosts[i]!,
        steps(now, 0, [
          [time.ghostIn[k]![i] ?? Infinity, 0.4, 1],
          [time.ghostOut[k]![i] ?? Infinity, 0.3, 0]
        ])
      )
    })
  })
}

/**
 * The sheets, each in a group with its band of pictograms and the gray copies
 * of them, and a painter of the column and the flag at `now`.
 */
export function column(sc: Scene) {
  const left = sc.g()
  const sheets = sheetsOf(sc, left)
  const timeAt = timed(sheets)
  const pill = flag(sc, left)
  const close = sc.text(80, 777, 'So SWOT can already flag a gauge whose datum is wrong.', 'tk-lede tk-halo', {
    style: 'font-size:36px;fill:var(--tm-ink)'
  })
  return {
    paint(now: number): void {
      paintSheets(sheets, timeAt(now), now)
      const lit = steps(
        now,
        1,
        FLAGS_OUT.flatMap(
          (out, i) =>
            [
              [out, 0.1, 0, EASE.line],
              [FLAGS_IN[i + 1]!, 0.3, 1]
            ] as const
        )
      )
      lift(close, now, SAID.flag - 0.3, 14)
      alpha(pill.hot, lit)
      const popped = sprung(now, FLAGS_IN[0]! - 0.065, 0.32, 0.52)
      alpha(pill.group, popped)
      const grow = 0.6 + 0.4 * popped
      place(
        pill.group,
        0,
        0,
        // Each later pop grows the pill by a tenth and back, eased at both ends of each half.
        FLAGS_IN.slice(1).reduce(
          (k, at) => k * (1 + 0.1 * quadInOut(1 - Math.abs(2 * run(now, at, 0.52, EASE.line) - 1))),
          grow
        )
      )
    }
  }
}
