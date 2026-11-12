import * as svg       from '@tidemark/kit/drawing'
import { type VNode } from 'vue'

import * as pass                              from '../../../lib/shared/heights/pass.ts'
import type { Stage }                         from '../../../lib/shared/heights/pace.ts'
import { HEIGHTS }                            from '../../../lib/shared/heights/schemas.ts'
import { type Frame, binAt, mapped, stackAt } from './frame.ts'
import { PARTS, painted }                     from './parts.ts'

/**
 * The usable samples sorted into the bins: the bin each one within reach of
 * the height falls in and its place up that bin's stack, and the tallest
 * stack.
 */
export interface Binned {
  placed  : ReadonlyMap<pass.Sample, { bin: number, place: number }>
  tallest : number
}

/**
 * Each row beneath the bins, the name it carries, the reach it reads off the
 * height, and the part that fills its bar.
 */
const ROWS = [
  ['Spread', 'spread', 'spread'],
  ['Bootstrap', 'bootstrap', 'interval'],
  ['Analytic', 'analytic', 'interval'],
  ['SWOT', 'swot', 'interval']
] as const

/**
 * The width in pixels a character of an axis label takes in small capitals,
 * and the least room left between two labels.
 */
export const LABEL = { gap: 12, glyph: 8 } as const

/**
 * Sorts the `usable` samples into bins `size` centimeters wide around
 * `height`, out to `reach` centimeters either side, in the order the samples
 * come.
 */
export function binned(usable: readonly pass.Sample[], height: number | null, reach = HEIGHTS.figure.reach, size = 1): Binned {
  const placed = new Map<pass.Sample, { bin: number, place: number }>()
  const counts = new Map<number, number>()
  if (height === null) return { placed, tallest: 0 }
  for (const sample of usable) {
    const bin = Math.round((sample.height - height) / (0.01 * size))
    if (Math.abs(bin) > reach / size) continue
    const place = counts.get(bin) ?? 0
    counts.set(bin, place + 1)
    placed.set(sample, { bin, place })
  }
  return { placed, tallest: Math.max(0, ...counts.values()) }
}

/**
 * A wait in milliseconds as a style writes it, or nothing where there is none.
 */
export const delayed = (wait: number | undefined): Record<string, string> | undefined =>
  wait ? { transitionDelay: `${wait}ms` } : undefined

/**
 * Every sample as a bead, stacked in its bin where the settings leave it
 * usable and within reach of the height, fallen a little out of its bin where
 * the clipping drops it, and waiting unseen on its cell otherwise, each moving
 * at its moment in `waits`, each in its surface's hue.
 */
function beads(frame: Frame, bins: Binned, stage: Stage, waits: ReadonlyMap<pass.Sample, number>, gauged: pass.Gauged): VNode[] {
  return gauged.samples.map(sample => {
    const held  = bins.placed.get(sample)
    const kept  = stage.kept.has(sample)
    const [x, y] = held
      ? [binAt(frame, held.bin), stackAt(frame, held.place) + (kept ? 0 : HEIGHTS.figure.fall)]
      : mapped(frame, [sample.east, sample.north])
    return (
      <circle
        class={PARTS.bead()}
        data-state={held ? kept ? undefined : 'out' : 'cell'}
        r={svg.fmt(frame.bead)}
        style={{
          translate: `${svg.fmt(x)}px ${svg.fmt(y)}px`,
          ...held && !kept ? undefined : { fill: painted(sample.surface)?.fill },
          ...delayed(waits.get(sample))
        }}
      />
    )
  })
}

/**
 * The tails the clipping drops, shaded beyond the outermost bins it keeps and
 * named, with a bound at each, shown only for the clipped reduction.
 */
function tails(frame: Frame, bins: Binned, stage: Stage, shown: boolean): VNode {
  const half = (binAt(frame, 1) - binAt(frame, 0)) / 2
  const kept = [...bins.placed].flatMap(([sample, { bin }]) => stage.kept.has(sample) ? [bin] : [])
  const [lo, hi] = kept.length > 0 ? [Math.min(...kept), Math.max(...kept)] : [0, 0]
  const [start, end] = [binAt(frame, -frame.reach / frame.size) - half, binAt(frame, frame.reach / frame.size) + half]
  const [low, high]  = [binAt(frame, lo) - half, binAt(frame, hi) + half]
  return (
    <g class={PARTS.tails()} data-shown={svg.flag(shown)}>
      {[[start, low], [high, end]].filter(([from, to]) => to! - from! > 0).map(([from, to]) => [
        <rect class={PARTS.tail()} {...svg.formatted({ height: frame.base - frame.top, width: to! - from!, x: from!, y: frame.top })} />,
        to! - from! > 56
          ? <text class={PARTS.clipped()} text-anchor='middle' x={svg.fmt((from! + to!) / 2)} y={frame.top + 16}>Clipped</text>
          : null
      ])}
      {[low, high].map(at => <path class={PARTS.bound()} d={svg.plumb(at, frame.top, frame.base)} />)}
    </g>
  )
}

/**
 * The label of the tick `cm` centimeters off the height, in meters from a
 * reach of a meter, the unit written after the ticks at the ends alone.
 */
export function ticked(cm: number, reach: number): string {
  if (cm === 0) return '0'
  const unit = reach >= 100 ? 'm' : 'cm'
  const size = unit === 'm' ? Number((Math.abs(cm) / 100).toFixed(2)) : Math.abs(cm)
  return `${cm > 0 ? '+' : '−'}${size}${Math.abs(cm) === reach ? ` ${unit}` : ''}`
}

/**
 * The ticks the bins' axis names, in centimeters off the height: its ends and
 * its middle, and halfway between where a quarter of the axis holds the label
 * at an end, half the label halfway, and the gap between them.
 */
export function ticksOf({ left, reach, right }: Frame): number[] {
  const room = (ticked(-reach, reach).length + ticked(-reach / 2, reach).length / 2) * LABEL.glyph + LABEL.gap
  return (right - left) / 4 >= room ? [-reach, -reach / 2, 0, reach / 2, reach] : [-reach, 0, reach]
}

/**
 * The bins' axis named at the ticks `ticksOf` gives, the height standing
 * through the bins.
 */
function axis(frame: Frame): VNode[] {
  const { base, left, reach, right, size, top } = frame
  return [
    <path class={PARTS.axis()} d={svg.level(base + 0.5, left, right)} />,
    ...ticksOf(frame).map(cm => {
      const end = Math.abs(cm) === reach
      return (
        <text
          class={PARTS.label()}
          text-anchor={end ? cm < 0 ? 'start' : 'end' : 'middle'}
          x={svg.fmt(end ? cm < 0 ? left : right : binAt(frame, cm / size))}
          y={base + 18}
        >
          {ticked(cm, reach)}
        </text>
      )
    }),
    <path class={PARTS.height()} d={svg.plumb(binAt(frame, 0), top - 4, base)} />
  ]
}

/**
 * The room in pixels the rows of the uncertainties give each name before its
 * bar, the room after the longest bar for its length, and the gap between the
 * two columns the rows stand in beside the disc.
 */
const NAMED = { after: 64, gap: 40, name: 80 } as const

/**
 * The spread and every uncertainty of the height beneath the bins, each a bar
 * to one scale of their own, named on the left with its length in
 * centimeters beside its end, in one column across a narrow drawing and two to
 * a row across the whole drawing where the bins stand beside the disc.
 */
function rows(frame: Frame, reduced: pass.Reduced): VNode[] {
  const { margin, row } = HEIGHTS.figure
  const across = frame.side ? 2 : 1
  const span   = (frame.width - 2 * (margin + 8) - (across - 1) * NAMED.gap) / across
  const long   = span - NAMED.name - NAMED.after
  const widest = Math.max(...ROWS.map(([, key]) => reduced[key] ?? 0)) || 1
  return ROWS.flatMap(([name, key, kind], place) => {
    const reach = reduced[key]
    const x     = margin + 8 + (place % across) * (span + NAMED.gap)
    const left  = x + NAMED.name
    const y     = frame.rows + (Math.floor(place / across) + 0.5) * row
    const bar   = Math.max(10, (reach ?? 0) / widest * long)
    return [
      <text class={PARTS.row()} x={svg.fmt(x)} y={svg.fmt(y + 4)}>{name}</text>,
      reach === null ? null : (
        <rect class={PARTS[kind]()} data-interval={key} {...svg.formatted({ height: 10, rx: 5, width: bar, x: left, y: y - 5 })} />
      ),
      <text class={PARTS[key === 'spread' ? 'stated' : 'measure']()} x={svg.fmt(left + (reach === null ? 0 : bar) + 10)} y={svg.fmt(y + 4)}>{pass.centimeters(reach)}</text>
    ].filter(part => part !== null)
  })
}

/**
 * The bins beneath the disc: every usable sample within reach of the height
 * as a bead in its centimeter's bin, the clipped tails shaded on the clipped
 * reduction, the height through the bins, and the spread and the
 * uncertainties beneath, or the beads alone, waiting on their cells, where the
 * pass gives no height.
 *
 * Args:
 *   frame   : Where the drawing places each part.
 *   bins    : The usable samples sorted into the bins.
 *   stage   : The samples the settings leave and keep.
 *   reduced : The height they give, or nothing where they give none.
 *   clipped : Whether the reduction drops the samples far from the median.
 *   waits   : The milliseconds each sample that changes waits before it does.
 *   gauged  : The gauge's pass the samples come from.
 */
export function stacked(
  frame   : Frame,
  bins    : Binned,
  stage   : Stage,
  reduced : pass.Reduced | null,
  clipped : boolean,
  waits   : ReadonlyMap<pass.Sample, number>,
  gauged  : pass.Gauged
): VNode[] {
  return [
    <g data-zoom='samples'>
      {reduced ? [tails(frame, bins, stage, clipped), ...axis(frame)] : null}
      <g>{beads(frame, bins, stage, waits, gauged)}</g>
    </g>,
    <g data-zoom='reading'>{reduced ? rows(frame, reduced) : null}</g>
  ]
}
