import * as svg from '@tidemark/kit/drawing'
import type { Ref, VNode } from 'vue'

import * as jumps from '../../../lib/shared/findings/jumps.ts'
import { HUE, INK, deep, interval, numerals, signed, tickLabel, tint, words } from './jumpband.tsx'
import { Band, bandTall } from './jumpsides.tsx'

/**
 * The hill each change draws stands over the line of its row, or under it,
 * as the key sets it out.
 */
export const UPSIDE: Readonly<Record<jumps.Key, 1 | -1>> = { expert: -1, l2: -1, l3: 1, sensor: 1 }

/**
 * The chip column each change takes, over the line first, then Level 2, then
 * Expert.
 */
const COLUMN: Readonly<Record<jumps.Key, number>> = { expert: 2, l2: 1, l3: 0, sensor: 0 }

/**
 * Every jump of every change at every gauge.
 */
export const CELLS = jumps.CAUSES.flatMap(cause => cause.cells)

/**
 * The centimeters every row's scale runs between, wide enough that no
 * interval is cut, the low end padded past the farthest foot so it never
 * meets the plot's edge.
 */
const SCALE = {
  high : Math.ceil(Math.max(...CELLS.map(cell => cell.applied.high)) / 5) * 5,
  low  : Math.floor(Math.min(...CELLS.map(cell => cell.applied.low)) / 10) * 10 - 5
}

/**
 * How a jump reads beside its interval.
 */
const said = (cell: jumps.Cell): string =>
  `${cell.name}, ${jumps.CAUSES.find(cause => cause.key === cell.cause)!.name}: ${signed(cell.applied.jump)} (${interval(cell.applied)})`
  + (cell.cause === 'expert' ? `, the interval ${jumps.clear(cell) ? 'stays clear of 0, so the dot is solid' : 'crosses 0, so the dot is pale'}` : '')

/**
 * A hill whose foot runs from `low` to `high` and whose peak stands `rise`
 * over the line `y` at `at`, hanging under it where `rise` is negative.
 */
const hill = (low: number, at: number, high: number, y: number, rise: number): string => {
  const top = y - rise
  return `M${svg.xy([low, y])} C${svg.xy([svg.lerp(low, at, 0.55), y])} ${svg.xy([svg.lerp(low, at, 0.62), top])} ${svg.xy([at, top])} `
    + `C${svg.xy([svg.lerp(at, high, 0.38), top])} ${svg.xy([svg.lerp(at, high, 0.45), y])} ${svg.xy([high, y])} Z`
}

/**
 * The hue a gauge's name takes, its clearest jump's change, else the link's.
 */
const hueOf = (station: string): string => {
  const best = jumps.at(station).toSorted((a, b) =>
    Number(jumps.clear(b)) - Number(jumps.clear(a)) || Math.abs(b.applied.jump) - Math.abs(a.applied.jump))[0]!
  return HUE[best.cause]
}

/**
 * A change's jump for its chip, a zero written with a plus-or-minus sign so
 * that every chip carries one.
 */
const chipText = (cell: jumps.Cell): string => {
  const text = signed(cell.applied.jump, true)
  return /^[+−]/u.test(text) ? text : `±${text}`
}

/**
 * One change's chip at a row, its jump written in a pill in the change's
 * hue, strong where its interval stays clear of 0.
 */
const chipOf = (cell: jumps.Cell, x: number, y: number, width: number): VNode => {
  const hue    = HUE[cell.cause]
  const strong = jumps.clear(cell)
  return (
    <g>
      <rect fill={tint(hue, strong ? 36 : 12)} height={20} rx={10} stroke={hue} stroke-opacity={strong ? 1 : 0.45} width={width} x={x} y={y} />
      <text style={{ ...numerals(11, strong ? INK.ink : deep(hue)), 'font-weight': strong ? '700' : '500' }} text-anchor='middle' x={svg.fmt(x + width / 2)} y={y + 14}>{chipText(cell)}</text>
    </g>
  )
}

/**
 * What the rows draw: the change the key lights, the marks a gauge's row
 * takes, the gauge whose band is open and the one the pointer stands on, and
 * whether motion stays still.
 */
export interface Drawn {
  readonly lit   : Ref<jumps.Key | null>
  readonly mark  : (station: string, label: string) => Record<string, unknown>
  readonly open  : string
  readonly over  : string | null
  readonly read  : Ref<number | null>
  readonly still : boolean
}

/**
 * How far a hill rises over its row's line.
 */
const RISE = 18

/**
 * Where a row's parts stand at `width`: the columns of chips, the room the
 * names take, the plot between `left` and `right` with its scale `x` and its
 * `ticks`, and each row's pitch.
 */
function layoutOf(width: number, phone: boolean) {
  const column = phone ? 52 : 58
  const nameW  = phone ? 0 : 124
  const left   = phone ? 6 : nameW + 3 * column + 12
  const right  = width - (phone ? 6 : 10)
  const x      = (value: number): number => svg.lerp(left, right, (value - SCALE.low) / (SCALE.high - SCALE.low))
  const step   = phone || x(10) - x(0) < 46 ? 20 : 10
  return {
    chipX : phone ? width - 3 * column : nameW,
    column,
    head  : phone ? 22 : 26,
    left,
    nameW,
    pill  : phone ? 48 : 52,
    pitch : phone ? 72 : 46,
    right,
    ticks : svg.range(Math.ceil(SCALE.low / step) * step, SCALE.high, step),
    x
  }
}

/**
 * One change's hill over its row's line `y`, its foot spanning the interval
 * on the scale `x`, lifted and heavier where its row is `on`, and drawn at
 * `opacity`.
 */
function hillOf(cell: jumps.Cell, x: (value: number) => number, y: number, on: boolean, opacity: number | string, eased: string): VNode {
  const a      = cell.applied
  const hue    = HUE[cell.cause]
  const inside = cell.cause === 'expert'
  const up     = UPSIDE[cell.cause] * RISE
  const strong = jumps.clear(cell)
  const shape  = hill(x(a.low), x(a.jump), x(a.high), y, up)
  return (
    <g style={{ opacity, transform: on ? `translate(0 ${-Math.sign(up) * 2}px) scale(1, 1.18)` : 'none', transformBox: 'fill-box', transformOrigin: up > 0 ? 'bottom' : 'top', transition: eased }}>
      {on || inside ? <path d={shape} fill='none' stroke='var(--tm-raised)' stroke-linejoin='round' stroke-width={on ? 6 : 4} /> : null}
      <path d={shape} fill={`color-mix(in srgb, ${hue} ${strong ? (on ? 88 : 78) : 30}%, transparent)`} stroke={hue} stroke-linejoin='round' stroke-width={strong ? (on ? 2.4 : 1.8) : (on ? 1.6 : 1.2)} />
      <path d={svg.plumb(x(a.jump), y, y - up)} stroke={strong ? INK.ink : deep(hue)} stroke-width={strong ? 2.4 : 1.6} />
      {inside
        ? (
            <g>
              <circle cx={svg.fmt(x(a.jump))} cy={svg.fmt(y - up)} fill='transparent' r={9} />
              <circle cx={svg.fmt(x(a.jump))} cy={svg.fmt(y - up)} fill={hue} r={3.5} stroke='var(--tm-raised)' stroke-width={1.5} />
            </g>
          )
        : null}
    </g>
  )
}

/**
 * Every gauge's row at `width`, the band of the open one beneath it.
 */
export function rows(width: number, phone: boolean, { lit, mark, open, over, read, still }: Drawn): VNode {
  const { chipX, column, head, left, pill, pitch, right, ticks, x } = layoutOf(width, phone)
  const openAt = jumps.ROWS.findIndex(row => row.station === open)
  const extra  = openAt >= 0 ? bandTall(open, width) : 0
  const tall   = head + pitch * jumps.ROWS.length + extra + 6
  const eased  = still ? 'none' : 'opacity var(--tm-time-fade) var(--tm-glide), fill var(--tm-time-fade) var(--tm-glide), stroke var(--tm-time-fade) var(--tm-glide), transform var(--tm-time-enter) var(--tm-glide)'
  const faded  = (key: jumps.Key): number | string => lit.value && lit.value !== key ? 0.2 : 'var(--tm-opacity-100)'
  const shown  = over ?? open
  return (
    <svg aria-label='The jump at each gauge, each a hill on its 95% interval' class='block' height={svg.fmt(tall)} role='group' style={{ transition: still ? 'none' : 'height var(--tm-time-enter) var(--tm-glide)' }} viewBox={`0 0 ${width} ${svg.fmt(tall)}`} width={width}>
      {ticks.map(tick => <text style={numerals(11, tick ? INK.quiet : INK.ink)} text-anchor='middle' x={svg.fmt(x(tick))} y={13}>{tickLabel(tick)}</text>)}
      {jumps.ROWS.flatMap((row, at) => {
        const cells = jumps.at(row.station)
        const top   = head + at * pitch
        const y     = phone ? top + 28 + RISE : top + pitch / 2
        const bed   = phone ? top + 26 : top
        const on    = shown === row.station
        const all   = row.station === jumps.ALL
        const moved = openAt >= 0 && at > openAt ? extra : 0
        const chips = cells.map(chipText).join(' ')
        const band  = open === row.station
          ? (
              <g>
                <rect fill={tint(hueOf(row.station), 8)} height={svg.fmt(extra - 4)} rx={6} width={width} x={0} y={svg.fmt(top + pitch)} />
                <Band fade={cell => ({ opacity: faded(cell.cause), transition: eased })} read={read} station={row.station} top={top + pitch} width={width} />
              </g>
            )
          : null
        return [
          <g {...mark(row.station, `${row.name} ${chips}: ${cells.map(said).join('; ')}`)} style={{ transform: `translate(0px, ${moved}px)`, transition: still ? 'none' : 'transform var(--tm-time-enter) var(--tm-glide)' }}>
            <rect fill={on || open === row.station ? tint(hueOf(row.station), 16) : all ? tint(INK.ink, 4) : 'transparent'} height={pitch} rx={6} style={{ transition: eased }} width={width} x={0} y={svg.fmt(top)} />
            <path d={ticks.filter(Boolean).map(tick => svg.plumb(x(tick), bed, top + pitch)).join(' ')} stroke={INK.rule} stroke-width={1} />
            <path d={svg.level(y, left, right)} stroke={INK.rule} stroke-width={1} />
            <path d={svg.plumb(x(0), bed, top + pitch)} stroke={INK.ink} stroke-width={1.5} />
            {cells.map(cell => hillOf(cell, x, y, on, faded(cell.cause), eased))}
            <text style={{ ...words(13, on ? deep(hueOf(row.station)) : INK.ink, on || all || cells.some(jumps.clear) ? 700 : 500), transition: eased }} x={phone ? 4 : 8} y={svg.fmt(phone ? top + 17 : y + 4.5)}>{row.name}</text>
            {cells.map(cell => (
              <g aria-hidden='true' style={{ opacity: faded(cell.cause), transition: eased }}>
                {chipOf(cell, chipX + COLUMN[cell.cause] * column + (column - pill) / 2, phone ? top + 3 : y - 10, pill)}
              </g>
            ))}
          </g>,
          band
        ]
      })}
    </svg>
  )
}

/**
 * A jump with its interval, or none where too few passes reach both sides.
 */
const read = (jump: jumps.Jump | undefined): string => jump
  ? `${signed(jump.jump)} (${signed(jump.low)} to ${signed(jump.high)})`
  : 'none'

/**
 * Every jump of every product as a table.
 */
export const table = (): VNode[] => [
  <table>
    <thead>
      <tr>{['Change', 'Gauge', 'Product', 'From', 'To', 'Window', 'Passes', 'Applied', 'Left out'].map(title => <th>{title}</th>)}</tr>
    </thead>
    <tbody>
      {jumps.PRODUCTS.flatMap(product => [...Map.groupBy(jumps.inProduct(product.key), jump => `${jump.change}\n${jump.station}`).values()].map(group => {
        const held    = group.find(jump => jump.corrected) ?? group[0]!
        const applied = group.find(jump => jump.corrected)
        const leftOut = group.find(jump => !jump.corrected)
        return (
          <tr>
            <td>{held.change}</td>
            <td>{jumps.namedOf(held.station)}</td>
            <td>{product.label}</td>
            <td>{held.start}</td>
            <td>{held.end}</td>
            <td>{`${held.days} days`}</td>
            <td>{`${held.before} and ${held.after}`}</td>
            <td>{read(applied)}</td>
            <td>{read(leftOut)}</td>
          </tr>
        )
      }))}
    </tbody>
  </table>
]
