import { markKey }           from '@tidemark/kit/chrome'
import { Choice }            from '@tidemark/kit/controls'
import { clamp, fmt, lerp }  from '@tidemark/kit/drawing'
import { ticks }             from 'd3-array'
import { type Ref, type VNode, ref, useId } from 'vue'

import { GOAL, GOALS, HELD, type Target, TARGET_LIST, heldAt, neededAt } from '../../../lib/shared/comparison/passes.ts'
import { sketched }                                                      from '../../shared/drawn.tsx'
import { GROWS, MARKS }                                                  from './marks.ts'
import { Counted, partOf }                                               from './parts.tsx'
import type { Take }                                                     from './picked.ts'

/**
 * The share of the orderings the columns' tick counts, as a whole percent.
 */
const PERCENT = Math.round(HELD * 100)

/**
 * The goal a reader picks and the pattern id hatching an unsettled column,
 * made once in a component's setup.
 */
export interface Pick {
  goal   : Ref<number>
  hatch  : string
  pills  : Choice<number>
}

export function goalPick(): Pick {
  const goal = ref<number>(GOAL)
  return { goal, hatch: useId(), pills: new Choice(goal, GOALS) }
}

/**
 * The key to the columns: each mark named once a reader reaches for it.
 */
const columnKey = (goal: number): VNode => markKey('static flex-row', [
  { mark: sketched([<rect class={MARKS.column()} height={15} rx={1.5} width={8} x={6} y={3} />]), name: `Passes until its interval holds inside ±${goal} cm` },
  {
    mark : sketched([<rect class={['fill-none', MARKS.open()]} height={15} width={8} x={6} y={3} />, <path class={MARKS.hatch()} d='M6 12 L14 4 M6 18 L14 10' />]),
    name : 'Not inside after every pass it has'
  },
  { mark: sketched([<path class={MARKS.tick()} d='M2 10 H18' />]), name: `Pass ${PERCENT}% of random orderings hold from` }
])

/**
 * How far the columns' scale reaches over the most passes any target needs,
 * and its least reach, in passes.
 */
const HEADROOM = 1.2
const LEAST    = 30

/**
 * The room the scale's numbers take at the field's start, in pixels, and the
 * least width a column's name runs on two lines.
 */
const GUTTER = 40
const ROOM   = 84

/**
 * Each target's name on two lines, in full and cut to fit a phone's columns,
 * in the order the targets are drawn.
 */
const NAMES: readonly (readonly [full: readonly [string, string], short: readonly [string, string]])[] = [
  [['Machias', 'radar'], ['Mach.', 'radar']],
  [['Machias', 'sonic'], ['Mach.', 'sonic']],
  [['Bath', 'museum'], ['Bath', '']],
  [['Stonington', 'harbor'], ['Ston.', '']],
  [['Jordan’s', 'pier'], ['Jord.', '']],
  [['Jonesport', 'pier'], ['Jones.', '']]
]

/**
 * The names on one line each, staggered across two rows where the columns run
 * narrower still.
 */
const TIGHT: readonly string[] = ['M. radar', 'M. sonic', 'Bath', 'Ston.', 'Jord.', 'Jones.']

/**
 * The top of the scale for `goal`: room over the most passes any target needs.
 */
function topOf(goal: number): number {
  const needed = TARGET_LIST.flatMap(each => neededAt(each, goal) ?? [])
  return Math.max(LEAST, Math.ceil(Math.max(0, ...needed) * HEADROOM / 5) * 5)
}

/**
 * What one column reads to draw itself: the card's size, goal, and hatch, the
 * scale's top and its map to pixels, the bar's width, the pitch between
 * columns, which of its two name forms it runs, and the column's center.
 */
interface Geometry {
  bar   : number
  field : number
  goal  : number
  hatch : string
  names : 0 | 1
  pitch : number
  top   : number
  x     : number
  y     : (passes: number) => number
}

/**
 * The column at `slot` for `each`: its bar, its hatch where its interval never
 * settles, its tick where 90% of the orderings hold, and its name.
 */
function columnOf(take: Take, each: Target, slot: number, geo: Geometry): VNode {
  const { bar, field, goal, hatch, names, pitch, top, x, y } = geo
  const needed = neededAt(each, goal)
  const held   = heldAt(each, goal)
  const end    = y(Math.min(needed ?? each.at, top))
  const [one, two] = NAMES[slot]![names]!
  return (
    <g class='cursor-pointer outline-none' data-station={each.station} {...take.picked.choosing(each.station)}>
      <desc>{`${each.label}: ${needed === null ? `not inside after ${each.at} passes` : `${needed} passes`}`}</desc>
      <rect class='fill-transparent' height={field + 38} rx={6} width={fmt(pitch - 4)} x={fmt(x - pitch / 2 + 2)} y={0} />
      <rect
        class={[needed === null ? '' : MARKS.column(), GROWS]}
        data-part='column'
        fill={needed === null ? `url(#${hatch})` : undefined}
        height={fmt(field - end)}
        rx={3}
        width={fmt(bar)}
        x={fmt(x - bar / 2)}
        y={fmt(end)}
      />
      {needed === null && <rect class={[MARKS.open(), 'fill-none']} height={fmt(field - end)} rx={3} width={fmt(bar)} x={fmt(x - bar / 2)} y={fmt(end)} />}
      {held !== null && <line class={MARKS.tick()} data-part='tick' x1={fmt(x - bar / 2 - 6)} x2={fmt(x + bar / 2 + 6)} y1={fmt(y(Math.min(held, top)))} y2={fmt(y(Math.min(held, top)))} />}
      {pitch < 46
        ? <text class={MARKS.ticker()} text-anchor='middle' x={fmt(x)} y={field + (slot % 2 ? 34 : 18)}>{TIGHT[slot]}</text>
        : [
          <text class={MARKS.ticker()} text-anchor='middle' x={fmt(x)} y={field + 18}>{one}</text>,
          <text class={MARKS.ticker()} text-anchor='middle' x={fmt(x)} y={field + 34}>{two}</text>
        ]}
    </g>
  )
}

/**
 * Every target's passes as a column across `width` pixels, `field` pixels
 * tall: the passes its median needs to settle inside `goal`, hatched to the
 * passes it holds where its interval never settles, a tick across it at the
 * pass from which 90% of the random orderings hold, and a ring about the one
 * picked. A press or Enter or Space picks one.
 */
function columnsOf(take: Take, look: { field: number, goal: number, hatch: string, width: number }): VNode {
  const { field, goal, hatch, width } = look
  const top    = topOf(goal)
  const pitch  = (width - GUTTER) / TARGET_LIST.length
  const bar    = Math.min(54, pitch * 0.5)
  const y      = (passes: number): number => lerp(field, 8, clamp(passes / top))
  const mid    = (slot: number): number => GUTTER + pitch * (slot + 0.5)
  const names  = pitch < ROOM ? 1 : 0
  const picked = take.picked.target.value
  const tip    = y(Math.min(neededAt(picked, goal) ?? picked.at, top))
  return (
    <svg aria-label='Passes each target needs to hold inside the goal' class='block overflow-visible' height={field + 40} role='group' width={fmt(width)}>
      <defs>
        <pattern height={6} id={hatch} patternTransform='rotate(45)' patternUnits='userSpaceOnUse' width={6}>
          <path class={MARKS.hatch()} d='M0 0 V6' />
        </pattern>
      </defs>
      {ticks(0, top, 4).map(value => (
        <g>
          <line class={MARKS.grid()} x1={GUTTER} x2={fmt(width)} y1={fmt(y(value))} y2={fmt(y(value))} />
          <text class={MARKS.ticker()} dominant-baseline='middle' text-anchor='end' x={GUTTER - 8} y={fmt(y(value))}>{value}</text>
        </g>
      ))}
      {TARGET_LIST.map((each, slot) => columnOf(take, each, slot, { ...look, bar, names, pitch, top, x: mid(slot), y }))}
      <rect
        class={[MARKS.ring(), 'pointer-events-none', GROWS]}
        height={fmt(field - tip + 8)}
        rx={5}
        style={{ transform: `translate(${fmt(mid(TARGET_LIST.indexOf(picked)) - bar / 2 - 5)}px, ${fmt(tip - 4)}px)` }}
        width={fmt(bar + 10)}
      />
    </svg>
  )
}

/**
 * The picked target's name and its count of passes, the count gliding to each
 * pick and led by a greater-than sign where its interval never settles.
 */
function readout(take: Take, goal: number): VNode {
  const target = take.picked.target.value
  const needed = neededAt(target, goal)
  return (
    <p class='m-0 flex min-w-0 items-baseline gap-10'>
      <span class='truncate text-15/1.3 text-ink'>{target.label}</span>
      <span class={['flex items-baseline font-title text-32/1 tabular-nums', needed === null ? 'text-apricot-text' : 'text-celadon-text']}>
        {needed === null && <span class='mr-2 text-18'>&gt;</span>}
        <Counted said={value => String(Math.round(value))} value={needed ?? target.at} />
      </span>
    </p>
  )
}

/**
 * The columns' card: the goal's choice over the columns, headed by the picked
 * target's count.
 */
export function leadOf(take: Take, pick: Pick, look: { field: number, width: number }): VNode {
  const goal = pick.goal.value
  return partOf(`Passes to ±${goal} cm`, readout(take, goal), (
    <div class='grid gap-12'>
      {pick.pills.pills('Goal', value => `±${value}`)}
      {columnsOf(take, { field: look.field, goal, hatch: pick.hatch, width: look.width })}
    </div>
  ), columnKey(goal))
}
