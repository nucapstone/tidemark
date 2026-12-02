import * as svg from '@tidemark/kit/drawing'
import type { Ref, VNode } from 'vue'

import * as jumps from '../../../lib/shared/findings/jumps.ts'
import { HEAD, INK, LANE, type Span, clamp, headOf, lanedAt, laneOf, numerals, scaleOf, signed, spanOf, tickLabel, wide, words } from './jumpband.tsx'

/**
 * The height a band takes under its row at the row's `width`, the labels'
 * washes and the line under them included.
 */
export const bandTall = (station: string, width: number): number => {
  const f = frameOf(station, width, 0)
  return Math.max(12 + f.head.tall + 14 + 18 + f.count * f.lane + (f.phone ? 52 : 32), washesOf(f).bottom + 16)
}

/**
 * Where a band's parts stand at `width` with its top at `top`: its layout,
 * the plot between `left` and `right` on the scale `x` with its `marks`, the
 * first lane and the baseline the axis's side labels set on.
 */
interface Frame {
  readonly cells  : jumps.Cell[]
  readonly count  : number
  readonly edge   : number
  readonly foot   : number
  readonly head   : ReturnType<typeof headOf>
  readonly high   : number
  readonly higher : boolean
  readonly lane   : number
  readonly lane0  : number
  readonly left   : number
  readonly low    : number
  readonly lower  : boolean
  readonly marks  : number[]
  readonly phone  : boolean
  readonly right  : number
  readonly sideW  : number
  readonly span   : Span
  readonly width  : number
  readonly x      : (value: number) => number
  readonly zero   : number
}

const frameOf = (station: string, width: number, top: number): Frame => {
  const span   = spanOf(width)
  const phone  = span === 'phone'
  const edge   = phone ? 8 : 14
  const room   = width - 2 * edge
  const cells  = lanedAt(station)
  const scale  = scaleOf(cells)
  const labelW = { phone: 0, tablet: 180, wide: 240 }[span]
  const sideW  = span === 'wide' ? 200 : 0
  const left   = edge + labelW + (phone ? 6 : 24)
  const right  = width - edge - sideW - (phone ? 6 : 18)
  const x      = (value: number): number => svg.lerp(left, right, (value - scale.low) / (scale.high - scale.low || 1))
  const head   = headOf(station, room)
  const lane0  = top + 12 + head.tall + 14 + 18
  return {
    cells,
    count  : cells.length,
    edge,
    foot   : lane0 + cells.length * LANE[span] + (phone ? 26 : 18),
    head,
    high   : scale.high,
    higher : scale.high > 0,
    lane   : LANE[span],
    lane0,
    left,
    low    : scale.low,
    lower  : scale.low < 0,
    marks  : svg.range(scale.low, scale.high + scale.step / 2, scale.step),
    phone,
    right,
    sideW,
    span,
    width,
    x,
    zero   : x(0)
  }
}

type Side = 'higher' | 'lower'

/**
 * The leading of a side label's lines, and the gap between the 0 line and a
 * side's words.
 */
const LEAD = 15

const GAP = 8

/**
 * Each side's wash, at rest and deepened: cool below 0, warm above.
 */
const WASH: Readonly<Record<Side, { deep: string, rest: string }>> = {
  higher : { deep: 'color-mix(in srgb, var(--tm-apricot) 30%, transparent)', rest: 'color-mix(in srgb, var(--tm-apricot) 14%, transparent)' },
  lower  : { deep: 'color-mix(in srgb, var(--tm-chambray) 34%, transparent)', rest: 'color-mix(in srgb, var(--tm-chambray) 16%, transparent)' }
}

/**
 * The words of each side, with its arrow where `glyphs`, and the hint the
 * line under them gives at rest.
 */
const SIDE: Readonly<Record<Side, (glyphs: boolean) => string[]>> = {
  higher : glyphs => ['SWOT', 'higher', glyphs ? 'after →' : 'after'],
  lower  : glyphs => [glyphs ? '← SWOT' : 'SWOT', 'lower', 'after']
}

const HINT = ['Point', 'along', 'the', 'axis', 'to', 'read', 'a', 'side']
/**
 * `parts` set on as few lines as fit `room` pixels at 12 px.
 */
const fitted = (parts: readonly string[], room: number): string[] => parts.reduce<string[]>((lines, part) => {
  const last = lines.at(-1)
  if (last !== undefined && wide(`${last} ${part}`) <= room) lines[lines.length - 1] = `${last} ${part}`
  else lines.push(part)
  return lines
}, [])

const widest = (lines: readonly string[]): number => Math.max(0, ...lines.map(line => wide(line)))
/**
 * A band's washes and the words set in them: each side's lines fitted to the
 * room between the 0 line and the plot's end, without the arrow where a word
 * holding it is wider than that room, the hint fitted to the larger room, the
 * foot's bottom, the washes' reach, and the box the ring goes around.
 */
interface Washes {
  readonly bottom : number
  readonly box    : [number, number, number, number]
  readonly from   : number
  readonly hint   : string[]
  readonly lines  : Readonly<Record<Side, string[]>>
  readonly onHigh : boolean
  readonly spans  : readonly (readonly [number, number])[]
  readonly to     : number
}

const washesOf = (f: Frame): Washes => {
  const roomHi = f.right - 4 - f.zero - GAP
  const roomLo = f.zero - GAP - f.left - 4
  const fit    = (side: Side, room: number): string[] =>
    fitted(SIDE[side](SIDE[side](true).every(part => wide(part) <= room)), room)
  const lines  = { higher: f.higher ? fit('higher', roomHi) : [], lower: f.lower ? fit('lower', roomLo) : [] }
  const hint   = fitted(HINT, Math.max(roomHi, roomLo))
  const count  = Math.max(1, lines.lower.length, lines.higher.length)
  const bottom = f.foot + (count - 1) * LEAD + 7 + hint.length * LEAD + 4
  const lo     = f.zero - GAP - widest(lines.lower)
  const hi     = f.zero + GAP + widest(lines.higher)
  const spans  = f.phone
    ? [...Array.from({ length: f.count }, (_, k) => [f.lane0 + k * f.lane + 26, f.lane0 + k * f.lane + 70] as const), [f.foot - 14, bottom] as const]
    : [[f.lane0 - 6, bottom] as const]
  return {
    bottom,
    box    : [Math.min(f.left, lo), f.foot - 14, Math.max(f.right, hi), bottom],
    from   : Math.max(2, Math.min(f.left, lo - 2)),
    hint,
    lines,
    onHigh : roomHi >= roomLo,
    spans,
    to     : Math.min(f.width - 2, Math.max(f.right, hi + 2))
  }
}

/**
 * One side's wash, its strips from the 0 line to the plot's end, the foot's
 * strip reaching past that end only where the side's words do.
 */
const washOf = (f: Frame, w: Washes, side: Side, fill: string): VNode[] => {
  const [x0, x1] = side === 'lower' ? [f.left, f.zero - 1.5] : [f.zero + 1.5, f.right]
  return w.spans.map(([y0, y1], n) => {
    const foot  = n === w.spans.length - 1
    const start = foot && x0 === f.left ? w.from : x0
    const end   = foot && x1 === f.right ? w.to : x1
    return <rect fill={fill} height={svg.fmt(y1 - y0)} rx={4} style={{ transition: 'fill var(--tm-time-hover) var(--tm-glide)' }} width={svg.fmt(end - start)} x={svg.fmt(start)} y={svg.fmt(y0)} />
  })
}

/**
 * One side's words set from the 0 line in the ink, bold where `strong`.
 */
const wordsOf = (f: Frame, w: Washes, side: Side, strong: boolean): VNode[] => {
  const end = side === 'lower'
  const x   = end ? f.zero - GAP : f.zero + GAP
  return w.lines[side].map((line, n) => (
    <text style={words(12, INK.ink, strong ? 700 : 400)} text-anchor={end ? 'end' : 'start'} x={svg.fmt(x)} y={svg.fmt(f.foot + n * LEAD)}>{line}</text>
  ))
}

/**
 * A dashed ring around the labels' `box`, held inside the band's `width`.
 */
const ringOf = ([x0, y0, x1, y1]: Washes['box'], width: number): VNode => {
  const from = Math.max(2, x0 - 8)
  const to   = Math.min(width - 2, x1 + 8)
  return <rect aria-hidden='true' data-part='ring' fill='none' height={svg.fmt(y1 - y0 + 10)} rx={8} stroke={INK.ink} stroke-dasharray='5 3' stroke-width={1.6} width={svg.fmt(to - from)} x={svg.fmt(from)} y={svg.fmt(y0 - 5)} />
}

/**
 * What the line standing on the axis shows for the value `read` holds: the
 * side it falls on, the words it reads, where it stands, and where those
 * words are set.
 */
const readingOf = (f: Frame, w: Washes, value: number | null): { at: number, said: string, side: Side | null, textX: number } => {
  const side  = value === null || Math.abs(value) < 0.05 ? null : value < 0 ? 'lower' : 'higher'
  const said  = side === null ? '0 cm: no move' : `${signed(Math.round((value ?? 0) * 10) / 10)}: SWOT ${side} after`
  const half  = wide(said) / 2
  const at    = value === null ? f.zero : f.x(value)
  const near  = Math.min(f.width - f.edge - half, w.box[2] - half, Math.max(f.edge + half, w.box[0] + half, at))
  return { at, said, side, textX: value === null ? f.zero + (w.onHigh ? GAP : -GAP) : near }
}

/**
 * What a pointer over a band, or the arrow keys once it has focus, do to the
 * value `read` holds.
 */
const readerOf = (f: Frame, read: Ref<number | null>): Record<string, unknown> => {
  const { high, low } = f
  const step = (high - low) / 40
  return {
    onBlur        : () => { read.value = null },
    onFocus       : () => { read.value ??= 0 },
    onKeydown     : (event: KeyboardEvent) => {
      const by = { ArrowLeft: -step, ArrowRight: step, End: high, Home: low }[event.key]
      if (by === undefined) return
      event.preventDefault()
      read.value = event.key === 'Home' || event.key === 'End' ? by : Math.min(high, Math.max(low, (read.value ?? 0) + by))
    },
    onPointerdown : (event: PointerEvent) => { pointed(event, f, read) },
    onPointerleave: (event: PointerEvent) => { if (event.pointerType === 'mouse') read.value = null },
    onPointermove : (event: PointerEvent) => { pointed(event, f, read) }
  }
}

const pointed = ({ clientX, currentTarget }: PointerEvent, { high, left, low, right, width }: Frame, read: Ref<number | null>): void => {
  const box = (currentTarget as SVGGraphicsElement).ownerSVGElement!.getBoundingClientRect()
  read.value = Math.min(high, Math.max(low, low + ((clientX - box.left) * width / box.width - left) / (right - left || 1) * (high - low)))
}

/**
 * The band's heading and the ticks of its axis.
 */
const headingOf = (f: Frame, top: number): VNode[] => {
  const { edge, head: { sub, title }, lane0, marks, width, x } = f
  return [
    ...title.map((text, n) => <text style={words(HEAD.size, INK.ink, 700)} x={edge} y={svg.fmt(top + 25 + n * HEAD.lead)}>{text}</text>),
    ...sub.map((text, n) => <text style={words(HEAD.subSize, INK.quiet)} x={edge} y={svg.fmt(top + 25 + title.length * HEAD.lead + 4 + n * HEAD.subLead)}>{text}</text>),
    ...marks.map(mark => {
      const text = mark ? `${tickLabel(mark)} cm` : '0'
      const near = wide(text, 11, true) / 2
      return <text style={numerals(11, mark ? INK.quiet : INK.ink)} text-anchor='middle' x={svg.fmt(clamp(x(mark), edge + near, width - edge - near))} y={svg.fmt(lane0 - 8)}>{text}</text>
    })
  ]
}

/**
 * The band opening under the row of `station` at `top`, `width` pixels wide:
 * a heading naming the gauge, the unit, and how a size reads, then every
 * change on one centimeter axis across the width, a bar from 0 to its jump
 * and a whisker under it over its 95% interval. The axis's two sides are
 * named under it, each in a wash, cool below 0 and warm above, ringed; a line
 * stands on the axis where the pointer is, or where the arrow keys move it
 * once the band has focus, and the line under the labels reads its value and
 * the side it falls on, that side's wash deepened. `fade` gives each change's
 * opacity, and `read` holds the value the line stands on.
 */
export function Band({ fade, read, station, top, width }: {
  fade    : (cell: jumps.Cell) => Record<string, number | string>
  read    : Ref<number | null>
  station : string
  top     : number
  width   : number
}): VNode {
  const f      = frameOf(station, width, top)
  const { edge, foot, lane0, left, marks, right, sideW, span, x } = f
  const w      = washesOf(f)
  const value  = read.value
  const { at, said, side, textX } = readingOf(f, w, value)
  const sides  = [...f.lower ? ['lower' as const] : [], ...f.higher ? ['higher' as const] : []]
  const lineY  = w.bottom - 7 - (w.hint.length - 1) * LEAD
  return (
    <g
      aria-label={`The axis at ${jumps.namedOf(station)}: point along it, or use the arrow keys, to read which side of 0 a size falls on`}
      class='cursor-crosshair touch-pan-y outline-none focus-visible:focus-ring'
      role='group'
      tabindex={0}
      {...readerOf(f, read)}
    >
      <rect fill='transparent' height={svg.fmt(w.bottom + 16 - top)} width={width} x={0} y={svg.fmt(top)} />
      {sides.flatMap(each => washOf(f, w, each, side === each ? WASH[each].deep : WASH[each].rest))}
      {headingOf(f, top)}
      {f.cells.map((cell, k) => laneOf(cell, k, { edge, fade, lane0, left, marks, right, sideW, span, width, x }))}
      {sides.flatMap(each => wordsOf(f, w, each, side === each))}
      {value === null ? null : <path d={svg.plumb(at, w.spans[0]![0], foot - 16)} stroke={INK.ink} stroke-dasharray='2 3' stroke-width={1.5} />}
      <text aria-live='polite' style={words(12, value === null ? INK.quiet : INK.ink, value === null ? 400 : 700)} text-anchor={value === null ? w.onHigh ? 'start' : 'end' : 'middle'} x={svg.fmt(textX)} y={svg.fmt(lineY + 4)}>
        {value === null ? w.hint.map((line, n) => <tspan dy={n === 0 ? 0 : LEAD} x={svg.fmt(textX)}>{line}</tspan>) : said}
      </text>
      {ringOf(w.box, width)}
    </g>
  )
}
