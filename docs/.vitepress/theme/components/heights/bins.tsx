import * as svg       from '@tidemark/kit/drawing'
import { type VNode } from 'vue'

import * as pass                              from '../../../lib/shared/heights/pass.ts'
import type { Stage }                         from '../../../lib/shared/heights/pace.ts'
import { HEIGHTS }                            from '../../../lib/shared/heights/schemas.ts'
import { type Frame, binAt, mapped, stackAt } from './frame.ts'
import { PARTS }                              from './parts.ts'

/**
 * The usable samples sorted into the bins: the bin each one within reach of
 * the height falls in and its place up that bin's stack, how many fall past
 * the bins below and above, and the tallest stack.
 */
export interface Binned {
  above   : number
  below   : number
  placed  : ReadonlyMap<pass.Sample, { bin: number, place: number }>
  tallest : number
}

/**
 * Each row beneath the bins, the name it carries, the reach it reads off the
 * height, and the class that dashes its bar.
 */
const ROWS = [
  ['spread', 'spread', PARTS.wide()],
  ['bootstrap', 'bootstrap', PARTS.interval()],
  ['analytic', 'analytic', PARTS.analytic()],
  ['SWOT', 'swot', PARTS.swot()]
] as const

/**
 * The centimeters off the height the bins' axis names.
 */
const TICKS = [-30, -15, 0, 15, 30]

/**
 * Sorts the `usable` samples into the centimeter bins around `height`, in the
 * order the samples come.
 */
export function binned(usable: readonly pass.Sample[], height: number | null): Binned {
  const placed = new Map<pass.Sample, { bin: number, place: number }>()
  const counts = new Map<number, number>()
  let [below, above] = [0, 0]
  if (height === null) return { above, below, placed, tallest: 0 }
  for (const sample of usable) {
    const bin = Math.round((sample.height - height) / 0.01)
    if (bin < -HEIGHTS.figure.reach) below += 1
    else if (bin > HEIGHTS.figure.reach) above += 1
    else {
      const place = counts.get(bin) ?? 0
      counts.set(bin, place + 1)
      placed.set(sample, { bin, place })
    }
  }
  return { above, below, placed, tallest: Math.max(0, ...counts.values()) }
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
 * at its moment in `waits`.
 */
function beads(frame: Frame, bins: Binned, stage: Stage, waits: ReadonlyMap<pass.Sample, number>): VNode[] {
  return pass.SAMPLES.map(sample => {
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
        style={{ translate: `${svg.fmt(x)}px ${svg.fmt(y)}px`, ...delayed(waits.get(sample)) }}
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
  const [start, end] = [binAt(frame, -HEIGHTS.figure.reach) - half, binAt(frame, HEIGHTS.figure.reach) + half]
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
 * The bins' axis named in centimeters off the height, the height standing
 * through the bins with its value above them, and the count past the bins on
 * either side.
 */
function axis(frame: Frame, bins: Binned, height: number): VNode[] {
  const { base, left, right, top } = frame
  const middle = binAt(frame, 0)
  return [
    <path class={PARTS.axis()} d={svg.level(base + 0.5, left, right)} />,
    ...TICKS.map(cm => {
      const end = Math.abs(cm) === HEIGHTS.figure.reach
      return (
        <text
          class={PARTS.label()}
          text-anchor={end ? cm < 0 ? 'start' : 'end' : 'middle'}
          x={svg.fmt(end ? cm < 0 ? left : right : binAt(frame, cm))}
          y={base + 18}
        >
          {cm === 0 ? '0' : `${cm > 0 ? '+' : '−'}${Math.abs(cm)}${end ? ' cm' : ''}`}
        </text>
      )
    }),
    <path class={PARTS.height()} d={svg.plumb(middle, top - 4, base)} />,
    <text class={PARTS.label()} text-anchor='middle' x={svg.fmt(middle)} y={top - 10}>
      {`${height.toFixed(3).replace('-', '−')} m`}
    </text>,
    bins.below ? <text class={PARTS.label()} x={left} y={top - 10}>{`◂ ${bins.below} below`}</text> : null,
    bins.above ? <text class={PARTS.label()} text-anchor='end' x={right} y={top - 10}>{`${bins.above} above ▸`}</text> : null
  ].filter(part => part !== null)
}

/**
 * The rows beneath the bins, the spread and every uncertainty of the height
 * as a bar either side of it on one scale of their own, the widest reaching
 * across, each named on the left and read out in centimeters on the right.
 */
function rows(frame: Frame, reduced: pass.Reduced): VNode[] {
  const { row } = HEIGHTS.figure
  const [left, right] = [frame.left + 76, frame.right - 64]
  const middle  = (left + right) / 2
  const widest  = Math.max(...ROWS.map(([, key]) => reduced[key] ?? 0)) || 1
  const across  = (meters: number): number => meters / widest * (right - left) / 2
  const centers = ROWS.map((_, place) => frame.rows + 14 + (place + 0.5) * row)
  return [
    <text class={PARTS.label()} text-anchor='middle' x={svg.fmt(frame.width / 2)} y={frame.rows}>
      Either side of the height, on a scale of their own
    </text>,
    <path class={PARTS.height()} d={svg.plumb(middle, centers[0]! - row / 2, centers.at(-1)! + row / 2)} />,
    ...ROWS.flatMap(([name, key, kind], place) => {
      const reach  = reduced[key]
      const y      = centers[place]!
      const [a, b] = [middle - across(reach ?? 0), middle + across(reach ?? 0)]
      return [
        <text class={PARTS.label()} x={frame.left} y={svg.fmt(y + 4)}>{name}</text>,
        reach === null ? null : (
          <path
            class={kind}
            d={`${svg.level(y, a, b)} ${svg.plumb(a, y - 5, y + 5)} ${svg.plumb(b, y - 5, y + 5)}`}
            data-interval={key}
          />
        ),
        <text class={PARTS.label()} text-anchor='end' x={frame.right} y={svg.fmt(y + 4)}>{pass.centimeters(reach)}</text>
      ].filter(part => part !== null)
    })
  ]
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
 */
export function stacked(
  frame   : Frame,
  bins    : Binned,
  stage   : Stage,
  reduced : pass.Reduced | null,
  clipped : boolean,
  waits   : ReadonlyMap<pass.Sample, number>
): VNode[] {
  return [
    ...reduced ? [tails(frame, bins, stage, clipped), ...axis(frame, bins, reduced.height), ...rows(frame, reduced)] : [],
    <g>{beads(frame, bins, stage, waits)}</g>
  ]
}
