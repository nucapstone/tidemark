import { markKey } from '@tidemark/kit/chrome'
import { fmt }     from '@tidemark/kit/drawing'
import { rollup }  from 'd3-array'
import { type VNode } from 'vue'

import { ORDERINGS, type Target, neededAt, settlesAt } from '../../../lib/shared/comparison/passes.ts'
import { sketched }                                    from '../../shared/drawn.tsx'
import { MARKS, logAt, logMarks }                      from './marks.ts'
import { partOf }                                      from './parts.tsx'

/**
 * The key to the orderings: a bead and the rule time order settles at.
 */
const orderingsKey = (): VNode => markKey('static flex-row', [
  { mark: sketched([<circle class={MARKS.bead()} cx={10} cy={10} r={4} />]), name: 'One random ordering, at the pass it holds from' },
  { mark: sketched([<path class={MARKS.needed()} d='M10 2 V18' />]), name: 'Time order holds from' }
])

/**
 * How many orderings settle at `goal`, one entry per ordering.
 */
const settledOf = (target: Target, goal: number): number => settlesAt(target, goal).filter(each => each !== null).length

/**
 * The sixty random orderings of the picked target's passes as beads, each
 * stacked at the pass from which its own interval stays inside `goal`, a rule
 * across the axis at the pass time order settles at, and where none settle,
 * a line saying so in place of the beads.
 */
function orderingsOf(target: Target, look: { goal: number, height: number, narrow: boolean, rise: number, width: number }): VNode {
  const { goal, height, narrow, rise, width } = look
  const settle = settlesAt(target, goal)
  const axis   = height - 22
  const base   = axis - 6
  const x      = (passes: number): number => logAt(passes, 20, width - 12, target.at)
  const stacks = rollup(settle.filter(each => each !== null), each => each.length, each => each)
  const step   = Math.min(rise, (base - 14) / Math.max(1, ...stacks.values()))
  const bead   = Math.max(1.5, Math.min(rise / 2 - 0.4, step / 2 - 0.2))
  const seen   = new Map<number, number>()
  const needed = neededAt(target, goal)
  return (
    <svg aria-label='The pass from which each random ordering holds' class='block overflow-visible' data-part='orderings' height={fmt(height)} role='img' width={fmt(width)}>
      {logMarks(narrow, target.at).map(passes => <text class={MARKS.ticker()} text-anchor='middle' x={fmt(x(passes))} y={height - 4}>{passes}</text>)}
      <line class={MARKS.grid()} x1={12} x2={fmt(width - 12)} y1={axis} y2={axis} />
      {settle.map((passes, index) => {
        if (passes === null) return null
        const up = seen.get(passes) ?? 0
        seen.set(passes, up + 1)
        return <circle class={MARKS.bead()} data-part='bead' key={index} cx={fmt(x(passes))} cy={fmt(base - up * step)} r={fmt(bead)} />
      })}
      {stacks.size === 0 && <text class={[MARKS.ticker(), 'fill-ink']} text-anchor='middle' x={fmt(width / 2)} y={fmt(axis / 2)}>None hold within {target.at} passes</text>}
      {needed !== null && <line class={MARKS.needed()} data-part='rule' x1={fmt(x(needed))} x2={fmt(x(needed))} y1={10} y2={axis} />}
    </svg>
  )
}

/**
 * The orderings' card: the beads of `target` at `goal`, `width` pixels across,
 * headed by how many orderings settle.
 */
export const orderingsCard = (target: Target, look: { goal: number, narrow: boolean, width: number }): VNode => {
  const { goal, narrow, width } = look
  return partOf(`${ORDERINGS} random orderings`, `${settledOf(target, goal)} hold`,
    orderingsOf(target, { goal, height: narrow ? 180 : 210, narrow, rise: narrow ? 7 : 8, width }),
    orderingsKey(), true)
}
