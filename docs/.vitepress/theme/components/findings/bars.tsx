import * as svg from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { FARTHEST, STATES, WIDEST, bare, plain, stateOf, type Ridge } from '../../../lib/shared/findings/ridges.ts'
import { CHIP } from './tidal.tsx'
import { INK, NEUTRAL, QUIET, STEEL, deeper, paintOf, tint, trackOf } from './ridging.ts'

/**
 * One run of a bar from `from` to `to`, shares of its track, in `paint`.
 */
interface Run {
  readonly from  : number
  readonly paint : string
  readonly to    : number
}

/**
 * The words of each state's entry in the key, in the text color the site has
 * for the hue of its bar where it has one.
 */
const SAID_IN = [QUIET, INK, 'var(--tm-apricot-text)'] as const
/**
 * The share of its track a key's bar of each state fills, so the three read as
 * a short, a middling, and a full bar.
 */
const SHARES = [0.3, 0.6, 1] as const
/**
 * The sides a bar's run can grow toward, from its left end, from its middle
 * toward the left, or from its middle toward the right.
 */
type Way = -1 | 0 | 1

/**
 * A bar `wide` across of `run` over a full `track`, from its left end, or from
 * its middle toward the side `way` names with a tick at the middle.
 */
const barOf = (wide: number, way: Way, run: Run, track: string): VNode => {
  const half = way ? wide / 2 : wide
  const rect = ({ from, paint, to }: Run, side: Way, key: string): VNode => {
    const [a, b] = [half * from, half * to]
    const start  = side === 0 ? a : side > 0 ? half + a : half - b
    return <rect fill={paint} height={8} key={key} width={svg.fmt(Math.max(0, b - a))} x={svg.fmt(start)} y={1} />
  }
  return (
    <svg aria-hidden='true' class='block flex-none' height={10} viewBox={`0 0 ${wide} 10`} width={wide}>
      {(way ? [-1, 1] as const : [0] as const).map(side => rect({ from: 0, paint: track, to: 1 }, side, `track${side}`))}
      {rect(run, way, 'run')}
      {way ? <path d={svg.plumb(wide / 2, 0, 10)} stroke={INK} stroke-width={1.6} /> : null}
    </svg>
  )
}

/**
 * A figure `wide` across of `words` over its bar, in a plain chip, the bar
 * painted by the state of `value` and filled by its share of `most`, from the
 * middle toward the side of its sign where `signed`.
 */
const figured = (words: string, value: number, most: number, signed: boolean, wide: number): VNode => {
  const size  = Math.abs(value)
  const state = stateOf(size)
  const way   = signed ? value < 0 ? -1 : 1 : 0
  return (
    <span class={CHIP({ tone: 'ink' })} style={{ height: '30px', justifyContent: 'center', padding: '0', width: `${wide}px` }}>
      <span class='grid justify-items-center gap-2 leading-14'>
        <span>{words}</span>
        <span class='flex h-10 items-center'>
          {barOf(wide - 36, way, { from: 0, paint: paintOf(state), to: Math.min(1, size / most) }, trackOf(state))}
        </span>
      </span>
    </span>
  )
}

/**
 * A row's bias figure, in a chip with its bar growing from the middle toward
 * its sign.
 */
export const biasChip = (gauge: Ridge): VNode => figured(bare(gauge.bias), gauge.bias, FARTHEST, true, 82)

/**
 * A row's spread figure, in a chip with its bar growing from the left.
 */
export const spreadChip = (gauge: Ridge): VNode => figured(`±${plain(gauge.deviation)}`, gauge.deviation, WIDEST, false, 74)

/**
 * One entry of the key as the site's drawings name their marks: the mark at
 * the size the drawing draws it, then its name in capitals in the mark's own
 * color.
 */
const named = (mark: VNode, words: string, color: string): VNode => (
  <span class='inline-flex items-center gap-8 caps whitespace-nowrap' style={{ color }}>{mark}<span>{words}</span></span>
)

/**
 * A ridge in small, in the key's gray, its middle half deepened where `middle`
 * holds.
 */
const hump = (middle: boolean): VNode => (
  <svg aria-hidden='true' class='block flex-none' height={14} viewBox='0 0 26 14' width={26}>
    <path d='M0 13C6 13 8.5 2 13 2S20 13 26 13Z' fill={tint(QUIET, middle ? 10 : 30)} />
    {middle ? <path d='M8.5 13C9.5 9 11 2 13 2S16.5 9 17.5 13Z' fill={tint(QUIET, 62)} /> : null}
    <path d='M0 13C6 13 8.5 2 13 2S20 13 26 13' fill='none' stroke={QUIET} stroke-width={1.5} />
  </svg>
)

/**
 * An entry of the key: the bar at the length a row draws it, before its words
 * in `color`.
 */
const entry = (words: string, share: number, way: Way, paint: string, track: string, color: string): VNode =>
  named(barOf(44, way, { from: 0, paint, to: share }, deeper(track)), words, color)

/**
 * The key to the ridges and to the bars, as the site's drawings lay out
 * theirs: the ridge's marks on one line and the bars' on the next, each mark
 * drawn at full size before its name, with no chip or box round either. On a
 * phone, as the site's narrow drawings stack their names, the ridge's marks
 * stand in two columns and the bars one under another.
 */
export const legend = (phone: boolean): VNode => {
  const line = phone
    ? 'grid grid-cols-[max-content_max-content] justify-start gap-x-20 gap-y-8'
    : 'flex flex-wrap gap-x-28 gap-y-8'
  return (
    <div aria-label='Key' class='grid gap-y-10 border-t border-rule pt-10' role='group'>
      <div class={[line, 'items-center']}>
        {named(hump(false), 'Every pass', QUIET)}
        {named(hump(true), 'Middle half', QUIET)}
        {named(
          <svg aria-hidden='true' class='block flex-none' height={14} viewBox='0 0 26 14' width={26}>
            <path d='M13 1V13' stroke={INK} stroke-linecap='round' stroke-width={2.5} />
          </svg>,
          'Bias',
          INK
        )}
      </div>
      <div class={phone ? 'grid items-center gap-y-8' : [line, 'items-center']}>
        {STATES.map((state, at) => entry(state.said, SHARES[at]!, 0, paintOf(state), trackOf(state), SAID_IN[at]!))}
        {entry('Left: bias below zero', 0.6, -1, STEEL, NEUTRAL, QUIET)}
        {entry(`Full at bias ${plain(FARTHEST)}+, SD ${plain(WIDEST)}+`, 1, 0, STEEL, NEUTRAL, QUIET)}
      </div>
    </div>
  )
}
