import * as svg from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { centimeters } from '../../../lib/shared/common/lengths.ts'
import * as jumps      from '../../../lib/shared/findings/jumps.ts'

/**
 * The paint a mark of the figure takes, each a role the site's palette
 * declares under both schemes.
 */
export const INK = { ink: 'var(--tm-ink)', quiet: 'var(--tm-quiet)', rule: 'var(--tm-rule)' } as const

/**
 * The hue each change draws in.
 */
export const HUE: Readonly<Record<jumps.Key, string>> = {
  expert : 'color-mix(in oklab, var(--tm-heath) 78%, var(--tm-ink))',
  l2     : 'var(--tm-ube-shown)',
  l3     : 'var(--tm-seacaller-shown)',
  sensor : 'var(--tm-october-shown)'
}

/**
 * A pale tint of `hue` laid on the card's own surface, drawn opaque.
 */
export const tint = (hue: string, share = 16): string => `color-mix(in srgb, ${hue} ${share}%, var(--tm-raised))`

/**
 * A hue deepened toward the ink, for words set in it.
 */
export const deep = (hue: string): string => `color-mix(in oklab, ${hue} 55%, var(--tm-ink))`

/**
 * Text set in the numerals at `size` pixels.
 */
export const numerals = (size = 11, fill: string = INK.quiet): Record<string, string> =>
  ({ 'fill': fill, 'font-family': 'var(--vp-font-family-mono)', 'font-size': `${size}px`, 'font-variant-numeric': 'tabular-nums' })

/**
 * Text set in the body face at `size` pixels.
 */
export const words = (size = 12, fill: string = INK.ink, weight = 400): Record<string, string> =>
  ({ 'fill': fill, 'font-family': 'var(--vp-font-family-base)', 'font-size': `${size}px`, 'font-weight': String(weight) })

/**
 * About how wide `text` sets in the body face at `size` pixels, 0.57 em a
 * character, and in the numerals at 0.6 em where `mono`.
 */
export const wide = (text: string, size = 12, mono = false): number => text.length * size * (mono ? 0.6 : 0.57) + 2

/**
 * A length in centimeters with its sign, and without its unit where `bare`.
 */
export const signed = (value: number, bare = false): string => {
  const text = centimeters(value, { signed: true })
  return bare ? text.replace(' cm', '') : text
}

/**
 * A tick of a centimeter axis, its sign kept and zero alone.
 */
export const tickLabel = (value: number): string => value > 0 ? `+${value}` : value < 0 ? `-${-value}` : '0'

/**
 * `value` held between `low` and `high`, or at their middle where the room
 * between them is negative.
 */
export const clamp = (value: number, low: number, high: number): number =>
  low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value))

/**
 * A jump's interval, its ends in centimeters.
 */
export const interval = (jump: jumps.Jump): string => `${signed(jump.low, true)} to ${signed(jump.high, true)}`

/**
 * The layouts of a band by its row's width.
 */
type Span = 'phone' | 'tablet' | 'wide'

const spanOf = (width: number): Span => width < 600 ? 'phone' : width < 1000 ? 'tablet' : 'wide'

/**
 * The size and leading of a band's heading, its title over the line saying
 * how to read it.
 */
const HEAD = { lead: 18, size: 13, subLead: 17, subSize: 12 }

/**
 * The height of one change's lane, by layout.
 */
const LANE = { phone: 72, tablet: 58, wide: 58 } as const

/**
 * `text` broken into lines no wider than `room` pixels at `size`, the body
 * face measuring near 0.46 em a character, so 0.5 keeps a margin.
 */
const wrapped = (text: string, room: number, size: number): string[] => text.split(' ').reduce<string[]>((lines, word) => {
  const last = lines.at(-1)
  if (last !== undefined && `${last} ${word}`.length * size * 0.5 + 2 <= room) lines[lines.length - 1] = `${last} ${word}`
  else lines.push(word)
  return lines
}, [])

/**
 * The words every band opens on, naming the gauge, the unit, and how a size
 * reads, and the height they take.
 */
const headOf = (station: string, room: number): { sub: string[], tall: number, title: string[] } => {
  const days  = jumps.at(station)[0]!.applied.days
  const who   = station === jumps.ALL ? 'every gauge together' : `the gauge at ${jumps.namedOf(station)}`
  const title = wrapped(`How far SWOT moved against ${who}, at each change`, room * 0.9, HEAD.size)
  const sub   = wrapped(
    `In centimeters: SWOT less the gauge over the ${days} days after a change, less the same over the ${days} days before. `
    + 'Near 0, the change left SWOT where it was; where the 95% interval stays clear of 0, the change moved it.',
    room * 0.94, HEAD.subSize)
  return { sub, tall: title.length * HEAD.lead + 4 + sub.length * HEAD.subLead, title }
}

/**
 * Where each change stands among a gauge's, Level 3 and the sensors first.
 */
const ORDER: Readonly<Record<jumps.Key, number>> = { expert: 2, l2: 1, l3: 0, sensor: 0 }

/**
 * The jumps at `station` in that order.
 */
const lanedAt = (station: string): jumps.Cell[] =>
  jumps.at(station).toSorted((a, b) => ORDER[a.cause] - ORDER[b.cause])

/**
 * A scale holding 0 and every interval of `cells`, ending on whole steps,
 * about five steps across.
 */
const scaleOf = (cells: readonly jumps.Cell[]): { high: number, low: number, step: number } => {
  const low  = Math.min(0, ...cells.map(cell => cell.applied.low))
  const high = Math.max(0, ...cells.map(cell => cell.applied.high))
  const step = [1, 2, 5, 10, 20, 25, 50].find(one => (high - low) / one <= 5) ?? 50
  return { high: Math.ceil(high / step) * step, low: Math.floor(low / step) * step, step }
}

/**
 * What a change's jump says, in two short lines, the move or no clear move,
 * then its interval.
 */
const readsOf = (cell: jumps.Cell): { head: string, tail: string } => {
  const a = cell.applied
  return {
    head : jumps.clear(cell) ? `${Math.abs(a.jump).toFixed(1)} cm ${a.jump > 0 ? 'higher' : 'lower'} after` : 'No clear move',
    tail : `Interval ${interval(a)}`
  }
}

/**
 * The height a band takes under its row at the row's `width`.
 */
export const bandTall = (station: string, width: number): number => {
  const span = spanOf(width)
  const head = headOf(station, width - 2 * (span === 'phone' ? 8 : 14)).tall
  return 12 + head + 14 + 18 + jumps.at(station).length * LANE[span] + (span === 'phone' ? 52 : 32)
}

/**
 * A change's swatch and name, its window under it in quiet words where
 * `dates` is set.
 */
const changeOf = (cell: jumps.Cell, x: number, y: number, short: boolean, dates: boolean): VNode => {
  const cause = jumps.CAUSES.find(one => one.key === cell.cause)!
  return (
    <g>
      <rect fill={HUE[cell.cause]} height={11} rx={3} width={11} x={svg.fmt(x)} y={svg.fmt(y - 10)} />
      <text style={words(13, deep(HUE[cell.cause]), 700)} x={svg.fmt(x + 17)} y={svg.fmt(y)}>{short ? cause.tag : cause.name}</text>
      {dates ? <text style={words(12, INK.quiet)} x={svg.fmt(x)} y={svg.fmt(y + 18)}>{cause.when}</text> : null}
    </g>
  )
}

/**
 * The words saying what a change did, bold in its hue where it moved SWOT,
 * its interval under them where `tail` is set.
 */
const readsAt = (cell: jumps.Cell, x: number, y: number, anchor: string, tail: boolean): VNode => {
  const { head, tail: rest } = readsOf(cell)
  const moved = jumps.clear(cell)
  return (
    <g>
      <text style={words(13, moved ? deep(HUE[cell.cause]) : INK.ink, moved ? 700 : 500)} text-anchor={anchor} x={svg.fmt(x)} y={svg.fmt(y)}>{head}</text>
      {tail ? <text style={numerals(11, INK.quiet)} text-anchor={anchor} x={svg.fmt(x)} y={svg.fmt(y + 17)}>{rest}</text> : null}
    </g>
  )
}

/**
 * What a band's lanes share: its layout, the lane each change takes from
 * `lane0`, the plot between `left` and `right` on the scale `x` with its
 * `marks`, the room `sideW` the wide layout keeps for each change's words,
 * and the opacity `fade` gives a change.
 */
interface Lanes {
  readonly edge  : number
  readonly fade  : (cell: jumps.Cell) => Record<string, number | string>
  readonly lane0 : number
  readonly left  : number
  readonly marks : number[]
  readonly right : number
  readonly sideW : number
  readonly span  : Span
  readonly width : number
  readonly x     : (value: number) => number
}

/**
 * One change's lane, number `k`: its words, a bar from 0 to its jump, and a
 * whisker under the bar over its 95% interval.
 */
function laneOf(cell: jumps.Cell, k: number, { edge, fade, lane0, left, marks, right, sideW, span, width, x }: Lanes): VNode {
  const lane = LANE[span]
  const a    = cell.applied
  const t0   = lane0 + k * lane
  const barY = span === 'phone' ? t0 + 48 : t0 + 32
  const mid  = t0 + lane / 2
  const text = signed(a.jump)
  const at   = clamp(x(a.jump), left + wide(text, 12, true) / 2, right - wide(text, 12, true) / 2)
  return (
    <g style={fade(cell)}>
      {span === 'phone'
        ? <g>{changeOf(cell, edge, t0 + 14, true, false)}{readsAt(cell, width - edge, t0 + 14, 'end', false)}</g>
        : span === 'wide'
          ? changeOf(cell, edge, mid - 4, false, true)
          : <g>{changeOf(cell, edge, mid - 4, true, false)}{readsAt(cell, edge, mid + 14, 'start', false)}</g>}
      <path d={marks.filter(Boolean).map(value => svg.plumb(x(value), barY - 12, barY + 18)).join(' ')} stroke={INK.rule} stroke-width={1} />
      <path d={[svg.level(barY + 14, x(a.low), x(a.high)), svg.plumb(x(a.low), barY + 11, barY + 17), svg.plumb(x(a.high), barY + 11, barY + 17)].join(' ')} stroke={INK.ink} stroke-width={1.5} />
      <rect fill={`color-mix(in srgb, ${HUE[cell.cause]} ${jumps.clear(cell) ? 78 : 38}%, transparent)`} height={14} rx={2} stroke={HUE[cell.cause]} stroke-width={1.2} width={svg.fmt(Math.max(1.5, Math.abs(x(a.jump) - x(0))))} x={svg.fmt(Math.min(x(0), x(a.jump)))} y={barY - 7} />
      <path d={svg.plumb(x(0), barY - 14, barY + 20)} stroke={INK.ink} stroke-width={1.5} />
      <text style={{ ...numerals(12, INK.ink), 'font-weight': '700' }} text-anchor='middle' x={svg.fmt(at)} y={svg.fmt(span === 'phone' ? t0 + 34 : t0 + 16)}>{text}</text>
      {span === 'wide' ? readsAt(cell, width - edge - sideW, mid - 4, 'start', true) : null}
    </g>
  )
}

/**
 * The words naming each side of the axis, the short form for a side whose
 * room beside the zero line holds no more.
 */
const SIDES = { higher: 'SWOT higher after →', higherShort: 'higher →', lower: '← SWOT lower after', lowerShort: '← lower' } as const

/**
 * The band opening under the row of `station` at `top`, `width` pixels wide:
 * a heading naming the gauge, the unit, and how a size reads, then every
 * change on one centimeter axis across the width, a bar from 0 to its jump
 * and a whisker under it over its 95% interval, the axis's sides named for
 * which way SWOT moved. `fade` gives each change's opacity.
 */
export function Band({ fade, station, top, width }: { fade: (cell: jumps.Cell) => Record<string, number | string>, station: string, top: number, width: number }): VNode {
  const span   = spanOf(width)
  const edge   = span === 'phone' ? 8 : 14
  const room   = width - 2 * edge
  const cells  = lanedAt(station)
  const scale  = scaleOf(cells)
  const labelW = { phone: 0, tablet: 180, wide: 240 }[span]
  const sideW  = span === 'wide' ? 200 : 0
  const left   = edge + labelW + (span === 'phone' ? 6 : 24)
  const right  = width - edge - sideW - (span === 'phone' ? 6 : 18)
  const x      = (value: number): number => svg.lerp(left, right, (value - scale.low) / (scale.high - scale.low || 1))
  const marks  = svg.range(scale.low, scale.high + scale.step / 2, scale.step)
  const lane   = LANE[span]
  const axisY  = top + 12 + headOf(station, room).tall + 14
  const lane0  = axisY + 18
  const foot   = lane0 + cells.length * lane + (span === 'phone' ? 26 : 18)
  const { sub, title } = headOf(station, room)
  const lower   = x(0) - 8 - left >= wide(SIDES.lower) ? SIDES.lower : SIDES.lowerShort
  const higher  = right - x(0) - 8 >= wide(SIDES.higher) ? SIDES.higher : SIDES.higherShort
  const lowerX  = Math.max(x(0) - 8, left + wide(lower))
  const higherX = Math.min(x(0) + 8, right - wide(higher))
  return (
    <g>
      {title.map((text, n) => <text style={words(HEAD.size, INK.ink, 700)} x={edge} y={svg.fmt(top + 25 + n * HEAD.lead)}>{text}</text>)}
      {sub.map((text, n) => <text style={words(HEAD.subSize, INK.quiet)} x={edge} y={svg.fmt(top + 25 + title.length * HEAD.lead + 4 + n * HEAD.subLead)}>{text}</text>)}
      {marks.map(value => {
        const text = value ? `${tickLabel(value)} cm` : '0'
        const half = wide(text, 11, true) / 2
        return <text style={numerals(11, value ? INK.quiet : INK.ink)} text-anchor='middle' x={svg.fmt(clamp(x(value), edge + half, width - edge - half))} y={svg.fmt(axisY + 10)}>{text}</text>
      })}
      {cells.map((cell, k) => laneOf(cell, k, { edge, fade, lane0, left, marks, right, sideW, span, width, x }))}
      {scale.low < 0 ? <text style={words(12, INK.quiet)} text-anchor='end' x={svg.fmt(lowerX)} y={svg.fmt(foot)}>{lower}</text> : null}
      {scale.high > 0 ? <text style={words(12, INK.quiet)} x={svg.fmt(higherX)} y={svg.fmt(foot)}>{higher}</text> : null}
    </g>
  )
}
