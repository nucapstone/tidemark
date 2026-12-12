import * as svg     from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { figure }  from '../../../lib/shared/common/lengths.ts'
import { clockOf } from '../../../lib/shared/findings/predicted.ts'
import * as datums from '../../../lib/shared/network/datums.ts'
import { LOOK }    from '../../shared/drawn.tsx'
import {
  EDGES, type Frame, LAYOUTS, type Layout, type Tier, frameOf, metersOf, tickOf
} from './frame.ts'

export { FITS, type Tier, tierOf } from './frame.ts'

/**
 * One moment of the drawing: the hour it stands at on the frame's lunar days,
 * the gauge's height then and the forecast's zero above NAVD 88, the middles
 * of bar 1 and of the stack, and the frame and layout it sets out in.
 */
interface Moment {
  readonly across : number
  readonly at     : number
  readonly first  : number
  readonly frame  : Frame
  readonly high   : number
  readonly layout : Layout
  readonly lift   : number
  readonly sea    : datums.Sea
  readonly stack  : number
  readonly tier   : Tier
}

/**
 * The small numerals of the scale and the drawing's names, in the quiet ink.
 */
const QUIET = `${LOOK.label()} tabular-nums`
/**
 * The hours between the samples the drawing's tide is traced through.
 */
const STEP = 0.25

/**
 * A bar of the moment `drawn` from `from` to `to` meters, standing at `x`, in
 * the class `hue`.
 */
function barOf(moment: Moment, from: number, to: number, x: number, hue: string): VNode {
  const { frame: { y }, layout: { half } } = moment
  return (
    <rect class={hue} height={svg.fmt(Math.max(Math.abs(y(from) - y(to)), 1))} rx={2} width={2 * half}
      x={svg.fmt(x - half)} y={svg.fmt(Math.min(y(from), y(to)))} />
  )
}

/**
 * An open chevron at `x`, `y`, pointing up where `up` and down otherwise.
 */
const chevron = (x: number, y: number, up: boolean): string => {
  const foot = y + (up ? 5 : -5)
  return `M${svg.xy([x - 3, foot])} L${svg.xy([x, y])} L${svg.xy([x + 3, foot])}`
}

/**
 * An open disc at `x`, `y` holding the number `n`, the number the drawing's
 * heights carry.
 */
const disc = (x: number, y: number, n: number): VNode => (
  <g>
    <circle class='fill-raised stroke-ink stroke-1.5' cx={svg.fmt(x)} cy={svg.fmt(y)} r={9} />
    <text class='fill-ink font-numerals text-11 tabular-nums' text-anchor='middle' x={svg.fmt(x)} y={svg.fmt(y + 4)}>
      {n}
    </text>
  </g>
)

/**
 * The gridlines, the water and its wash, the two zeros run out past the bars,
 * and the forecast's beads standing the moment's lift above the water.
 */
function groundOf({ frame, lift, layout, sea, stack }: Moment): VNode[] {
  const { base, right, x, y } = frame
  const steps   = svg.range(frame.start, frame.start + frame.span, STEP)
  const water   = steps.map((hour): svg.Point => [x(hour), y(datums.heightAt(sea, hour))])
  const printed = steps.map((hour): svg.Point => [x(hour), y(datums.heightAt(sea, hour) + lift)])
  const reach   = stack + layout.half + 4
  return [
    ...metersOf(frame).map(value => <path class='pen-rule stroke-1' d={svg.level(y(value), EDGES.left, right)} />),
    <path class='raised-fill-toronto/10'
      d={`${svg.trail(water)} L${svg.xy([right, base])} L${svg.xy([EDGES.left, base])} Z`} />,
    <path class='pen-cashmere-shown stroke-1.5 dash-datum' d={svg.level(y(0), EDGES.left, reach)} />,
    <path class='pen-cashmere-shown stroke-2.5' d={svg.level(y(-sea.below), EDGES.left, reach)} />,
    <path class='pen-toronto-deep stroke-2.5 dark:pen-toronto-mid' d={svg.trail(water)} stroke-linejoin='round' />,
    <path class='pen-apricot-shown stroke-3' d={svg.trail(printed)} stroke-dasharray='0.1 6' stroke-linecap='round' />
  ]
}

/**
 * The three heights of the moment, each beside the class it is written in:
 * the forecast's, the gap's, and the gauge's.
 */
const heightsOf = ({ high, sea }: Moment): (readonly [string, string])[] => [
  [meters(high + sea.below, true), 'fill-apricot-text'],
  [meters(sea.below), 'fill-ink'],
  [meters(high, true), 'fill-toronto-shown']
]

/**
 * What a screen reader hears in place of the drawing.
 */
const labelOf = ({ at, high, lift, sea }: Moment): string =>
  `Two tides at ${sea.label} on NAVD 88 at ${clockOf(at)}, and beside them the forecast’s height of `
  + `${meters(high + sea.below, true)} ${lift > 0.06 ? 'standing on NAVD 88' : 'standing on mean lower low water'} `
  + `next to one column of the ${meters(sea.below)} gap under the gauge’s ${meters(high, true)}`

/**
 * The plumb line at the moment, the dotted leaders from its two beads to the
 * bars, the arrow across the gap between the beads where it has room, and the
 * beads themselves.
 */
function markedOf({ at, first, frame, high, layout: { half }, lift, stack }: Moment): VNode[] {
  const [cx, wet, dry] = [frame.x(at), frame.y(high), frame.y(high + lift)]
  return [
    <path class='pen-quiet stroke-1' d={svg.plumb(cx, Math.min(dry, wet), frame.base)} />,
    <path class='pen-quiet stroke-1 dash-dotted' d={svg.level(dry, cx + 6, first - half - 3)} />,
    <path class='pen-quiet stroke-1 dash-dotted' d={svg.level(wet, cx + 6, stack - half - 3)} />,
    ...dry < wet - 16
      ? [<path class='pen-ink stroke-2'
          d={`${svg.plumb(cx, dry + 6, wet - 6)} ${chevron(cx, dry + 6, true)} ${chevron(cx, wet - 6, false)}`} />]
      : [],
    <circle class='solid-apricot-shown' cx={svg.fmt(cx)} cy={svg.fmt(dry)} r={4.5} />,
    <circle class='solid-toronto-deep dark:solid-toronto-mid' cx={svg.fmt(cx)} cy={svg.fmt(wet)} r={4.5} />
  ]
}

/**
 * The words `text` at `x`, `y` in the class `hue`, ringed in the plate's own
 * ground `ring` pixels wide, so a line under them never reads through.
 */
const said = (x: number, y: number, text: string, hue: string, anchor = 'start', ring = 4): VNode => (
  <text class={hue} paint-order='stroke' stroke='var(--tm-raised)' stroke-linejoin='round' stroke-width={ring}
    text-anchor={anchor} x={svg.fmt(x)} y={svg.fmt(y)}>
    {text}
  </text>
)

/**
 * The scale on the left in meters on NAVD 88, a tick where each lunar day ends
 * and its name at its middle, and the name of mean lower low water.
 */
function scaleOf({ frame, layout, sea }: Moment): VNode[] {
  const { right, start, x, y } = frame
  const ends = svg.range(1, Math.ceil(frame.span / datums.LUNAR) - 1, 1)
    .map(day => x(start + day * datums.LUNAR))
    .filter(one => one < right - 4)
  const days = svg.range(0, Math.ceil(frame.span / datums.LUNAR) - 1, 1)
    .map(day => ({
      day,
      from : Math.max(x(start + day * datums.LUNAR), EDGES.left),
      to   : Math.min(x(start + (day + 1) * datums.LUNAR), right)
    }))
    .filter(one => one.to - one.from > 64)
  return [
    ...ends.map(one => <path class='pen-quiet stroke-1' d={svg.plumb(one, frame.base, frame.base + 6)} />),
    ...metersOf(frame).map(value =>
      said(EDGES.left - 6, y(value) + 4, tickOf(value), value === 0 ? `${QUIET} fill-ink font-600` : QUIET, 'end')),
    said(2, layout.top - 12, 'Meters · NAVD 88', QUIET),
    ...days.map(one => said((one.from + one.to) / 2, layout.tall - 8, `Day ${one.day + 1}`, QUIET, 'middle')),
    said(EDGES.left + 12, y(-sea.below) - 8, 'MLLW', `${QUIET} fill-ink`, 'start', 6)
  ]
}

/**
 * Bar 1, the forecast's height standing on its own zero with a foot in the
 * ink, beside one column of the gap under the gauge's height, the gap numbered
 * beside its own segment.
 */
function stackOf(moment: Moment): VNode[] {
  const { first, frame: { y }, high, layout: { half }, lift, sea, stack } = moment
  return [
    barOf(moment, -sea.below, 0, stack, 'raised-fill-cashmere/30 stroke-cashmere-shown stroke-1'),
    barOf(moment, 0, high, stack, 'solid-toronto-deep dark:solid-toronto-mid'),
    barOf(moment, lift - sea.below, high + lift, first, 'raised-fill-apricot/30 stroke-apricot-shown stroke-1.5'),
    <path class='pen-ink stroke-2' d={svg.level(y(lift - sea.below), first - half - 4, first + half + 4)} />,
    disc(stack + half + 14, (y(0) + y(-sea.below)) / 2, 2)
  ]
}

/**
 * The three heights held still while the tide moves: on a phone in a row of
 * thirds across the top, each under its disc, with the discs repeated at the
 * bars, and otherwise the forecast's and the gauge's over their columns and
 * the gap's beside its own segment.
 */
function writtenOf(moment: Moment): VNode[] {
  const { across, first, frame: { y }, high, layout: { half, pin }, lift, sea, stack } = moment
  const heights = heightsOf(moment)
  const at      = (x: number, top: number, which: number, anchor = 'middle'): VNode =>
    said(x, top, heights[which]![0], `${heights[which]![1]} font-text lining-nums tabular-nums ${pin}`, anchor)
  const third   = (which: number): number => across * (2 * which + 1) / 6
  return moment.tier === 'narrow'
    ? [
        disc(first, y(lift - sea.below) + 16, 1),
        disc(stack, y(Math.max(high, 0)) - 16, 3),
        ...heights.flatMap((_, which) => [disc(third(which), 12, which + 1), at(third(which), 46, which)])
      ]
    : [
        disc(first, 16, 1), at(first, 54, 0),
        disc(stack, 16, 3), at(stack, 54, 2),
        at(stack + half + 30, (y(0) + y(-sea.below)) / 2 + 7, 1, 'start')
      ]
}

/**
 * The tide at `sea` over the frame's lunar days, the moment `hour` stands at
 * on them, and the sum beside it: bar 1 the forecast's height standing on its
 * own zero, `lift` above NAVD 88, beside one column of the gap under the
 * gauge's height, each height held over its column and the gap's beside its
 * own segment, set out for a drawing `across` pixels wide at `tier`.
 */
export function drawingOf(sea: datums.Sea, hour: number, lift: number, tier: Tier, across: number): VNode {
  const layout = LAYOUTS[tier]
  const frame  = frameOf(sea, across, layout)
  const at     = frame.start + ((hour - frame.start) % frame.span + frame.span) % frame.span
  const first  = frame.right + layout.first
  const high   = datums.heightAt(sea, at)
  const moment = { across, at, first, frame, high, layout, lift, sea, stack: first + layout.gap, tier }
  return (
    <svg aria-label={labelOf(moment)} class={LOOK.drawing()} role='img' viewBox={`0 0 ${across} ${layout.tall}`}>
      {groundOf(moment)}
      {markedOf(moment)}
      {stackOf(moment)}
      {writtenOf(moment)}
      {scaleOf(moment)}
    </svg>
  )
}

/**
 * A height in meters to the centimeter, with its sign where `signed`.
 */
export const meters = (value: number, signed = false): string => `${figure(value, { places: 2, signed })} m`