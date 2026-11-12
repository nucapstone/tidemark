import * as svg       from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { figure }   from '../../../lib/shared/common/lengths.ts'
import * as found   from '../../../lib/shared/findings/traces.ts'
import * as figured from './figure.tsx'
import * as marks   from './marks.tsx'

/**
 * Stacks dots into columns, each dot's column by its place across in steps
 * of `bin` pixels and its level up from its row's floor, beside the tallest
 * column of each row.
 */
function pileOf(
  xs   : readonly number[],
  rows : readonly number[],
  bin  : number
): { levels: number[], tallest: number[], xs: number[] } {
  const counts = new Map<string, number>()
  const levels = xs.map((x, index) => {
    const key   = `${rows[index]}:${Math.round(x / bin)}`
    const level = counts.get(key) ?? 0
    counts.set(key, level + 1)
    return level
  })
  const tallest: number[] = []
  for (const [key, count] of counts) {
    const row    = Number(key.split(':')[0])
    tallest[row] = Math.max(tallest[row] ?? 0, count)
  }
  return { levels, tallest, xs: xs.map(x => Math.round(x / bin) * bin) }
}

/**
 * One group's floor in the pile: where it runs across, where its base, its
 * zero, and its median stand, and its name and hue.
 */
interface Floor {
  readonly base   : number
  readonly from   : number
  readonly hue    : marks.Hue
  readonly median : number
  readonly name   : string
  readonly room   : number
  readonly to     : number
  readonly zero   : number
}

/**
 * Sets every pass at the gauge into the pile `grouping` lays out, one row per
 * group where it groups the passes at all, and each row's floor, a pass its
 * group drops held where the whole pile would set it, so it fades where it
 * stands.
 */
function laid({ keeps, one, reach }: marks.Charting, grouping: marks.Grouping, width: number, tall: number) {
  const [lo, hi] = [Math.min(0, one.usual) - reach, Math.max(0, one.usual) + reach]
  const [top, bottom] = [30, tall - 24]
  const rows     = grouping.key === 'none' ? 1 : grouping.names.length
  const rowOf    = (index: number): number => grouping.key === 'none' ? 0 : grouping.at[index]!
  const room     = (bottom - top) / rows
  const baseOf   = (row: number): number => top + (row + 1) * room
  const x        = (value: number): number =>
    svg.lerp(14, width - 14, (svg.clamp(value, lo, hi) - lo) / (hi - lo))
  const bin      = svg.clamp((width - 28) / ((hi - lo) * 1.2), 4.5, 9)
  const xs       = one.passes.map(trace => x(trace.residual))
  const kept     = pileOf(xs, one.passes.map((_, index) => keeps[index] ? rowOf(index) : -1), bin)
  const whole    = pileOf(xs, one.passes.map((_, index) => rowOf(index)), bin)
  const step     = Math.min(bin, ...whole.tallest.filter(Boolean).map(height => (room - 22) / height))
  const spots    = one.passes.map((_, index): svg.Point => {
    const pile = keeps[index] ? kept : whole
    return [pile.xs[index]!, baseOf(rowOf(index)) - (pile.levels[index]! + 0.5) * step - 1]
  })
  const floors   = Array.from({ length: rows }, (_, row): Floor => {
    const passes = one.passes.filter((_trace, index) => rowOf(index) === row && keeps[index])
    return {
      base   : baseOf(row),
      from   : 14,
      hue    : grouping.medians[row]!,
      median : x(found.keptOf(passes).length > 0 ? found.offsetOf(passes) : one.usual),
      name   : grouping.key === 'none' ? '' : grouping.names[row]!,
      room,
      to   : width - 14,
      zero : x(0)
    }
  })
  return { floors, hi, lo, r: Math.max(1.6, step / 2 - 0.4), spots }
}

/**
 * Draws each floor of a pile, its zero, its median, its name, and its rule,
 * shown where its grouping is the one drawn and faded where it is not.
 */
const floorsOf = (floors: readonly Floor[], shown: boolean): VNode[] => floors.map(floor => (
  <g class={[figured.MOVE, shown ? 'opacity-100' : 'opacity-0']}>
    <path class='pen-grid stroke-1' d={svg.level(floor.base, floor.from, floor.to)} />
    <path class='pen-celadon-shown stroke-1.5'
      d={svg.plumb(floor.zero, floor.base - floor.room + 18, floor.base)} />
    <path class={[marks.HUES[floor.hue].line, 'stroke-2 dash-guide']}
      d={svg.plumb(floor.median, floor.base - floor.room + 18, floor.base)} />
    {floor.name
      ? (
        <text class={['caps', marks.HUES[floor.hue].label]} x={svg.fmt(floor.from)}
          y={svg.fmt(floor.base - floor.room + 12)}>
          {floor.name}
        </text>
      )
      : null}
  </g>
))

/**
 * Draws every pass at the gauge piled by its residual, a row per group, each
 * dot traveling to its place as the grouping or the dropped groups change,
 * the floors of the other groupings held faded so they fade in rather than
 * appear.
 */
export function pileChart(charting: marks.Charting, width: number, tall: number): VNode {
  const { family, grouping, keeps, one } = charting
  const all   = (['none', 'year', 'way'] as const)
    .map(key => ({ key, placed: laid(charting, marks.groupingOf(one, key), width, tall) }))
  const now   = all.find(each => each.key === grouping.key)!.placed
  const first = now.floors[0]!
  return (
    <svg aria-label={`Every pass at ${one.name} piled by its residual`}
      class='block h-auto w-full select-none' role='group' viewBox={`0 0 ${width} ${tall}`}>
      {all.map(each => floorsOf(each.placed.floors, each.placed === now))}
      <text class={['caps fill-celadon-text', figured.MOVE, grouping.key === 'none' ? 'opacity-100' : 'opacity-0']}
        text-anchor='end' x={svg.fmt(first.zero - 4)}
        y={svg.fmt(first.base - first.room + 28)}>
        Gauge 0
      </text>
      {one.passes.map((trace, index) => marks.markOf(
        family.pass,
        trace,
        keeps[index]!,
        now.spots[index]!,
        grouping.hues[grouping.at[index]!]!,
        now.r
      ))}
      {[now.lo, now.hi].map((value, index) => (
        <text class='fill-quiet font-numerals text-11' text-anchor={index ? 'end' : 'start'}
          x={index ? width - 14 : 14} y={tall - 6}>
          {figure(value, { places: 0, signed: true })}
        </text>
      ))}
    </svg>
  )
}

