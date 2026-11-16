import { Reach, WORDS, everyValue }                   from '@tidemark/kit/chrome'
import { Choice }                                     from '@tidemark/kit/controls'
import * as svg                                       from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref } from 'vue'

import { figure }               from '../../../lib/shared/common/lengths.ts'
import * as tides               from '../../../lib/shared/findings/tides.ts'
import { LOOK, useColumn }      from '../../shared/drawn.tsx'
import { tableOf }              from './figure.tsx'
import { PARTS, Scrub, titled } from './parts.tsx'
import * as tidal               from './tidal.tsx'

/**
 * Where the short records' plot lays its lengths out on a column `width`
 * pixels wide, the plot's bottom, top, and height, the departures its log
 * axis reaches from `lo` to `hi`, and where a record length and a departure
 * each stand.
 */
interface Laid {
  bottom : number
  hi     : number
  lo     : number
  tall   : number
  top    : number
  width  : number
  x      : (day: number) => number
  y      : (value: number) => number
}

/**
 * The words under the short records' axis across, split where a narrow column
 * sets them on two lines.
 */
const ACROSS = ['record length, days', 'each tick a gauge'] as const
/**
 * The title over the short records' plot, split where a narrow column sets
 * it on two lines.
 */
const TITLE = ['How far a short record’s fit', 'sits from NOAA’s'] as const

/**
 * The departure of each constituent from NOAA's against the length of the
 * record it was fit over, one line for each constituent on a log axis, each
 * low-cost gauge's record length a tick along the foot, under a choice of
 * amplitude or phase beside the key, the length a reader reaches reading out
 * its gauges and each constituent's departure, over every value folded shut
 * as a table.
 */
export const ShortRecords = defineComponent({
  name  : 'ShortRecords',
  slots : WORDS,

  setup(_, { slots }) {
    const column = useColumn()
    const part   = ref<tidal.Part>('amplitude')
    const choice = new Choice(part, ['amplitude', 'phase'] as const)
    const reach  = new Reach<number | null>(ref(null))
    const laid   = computed(() => laidOut(part.value, column.across.value))
    const scrub  = new Scrub(computed({ get: () => reach.picked.value ?? 0, set: index => { reach.picked.value = index } }), {
      across    : true,
      hold      : index => { reach.hold(index) },
      label     : 'The record length the figure reads out, stepped with the arrow keys',
      marks     : computed(() => tides.LENGTHS.map((length, index) => [index, [laid.value.x(length.days), laid.value.y(length.values[tides.CONSTITUENTS[0]!]![part.value])]] as const)),
      release   : reach.release,
      valueText : index => readLength(index, part.value)
    })
    return () => {
      const shown = reach.shown.value
      return (
        <div>
          {slots.default?.()}
          <div class={PARTS.base()}>
            <div class={PARTS.controls()}>
              {choice.pills('Departure', option => tidal.PARTED[option].title)}
            </div>
            {tidal.constituentKey()}
            <p aria-live='polite' class={PARTS.readout()} data-part='readout'>{readLength(shown, part.value)}</p>
            <div class={LOOK.chart()} data-visual='tide-short' ref={column.box}>
              {plotted(laid.value, part.value, scrub, shown)}
            </div>
            {everyValue(() => tableOf(['Days', 'Gauges', 'Stretches', ...tides.CONSTITUENTS],
              tides.LENGTHS.map(length => [length.days.toLocaleString('en-US'), length.gauges.join('; '), length.stretches,
                ...tides.CONSTITUENTS.map(name => figure(length.values[name]![part.value]))])))}
          </div>
        </div>
      )
    }
  }
})

/**
 * Spaces the name set at the end of each line at least 19 pixels apart in
 * height, keeping their order, each as near its line's end as the spacing
 * allows.
 */
function ends(at: readonly (readonly [string, number])[]): (readonly [string, number])[] {
  const placed: (readonly [string, number])[] = []
  for (const [name, up] of at.toSorted((one, other) => one[1] - other[1])) {
    placed.push([name, Math.max(up, (placed.at(-1)?.[1] ?? -Infinity) + 19)] as const)
  }
  const over = Math.max(0, (placed.at(-1)?.[1] ?? 0) - Math.max(...at.map(([, up]) => up)))
  return placed.map(([name, up]) => [name, up - over / 2] as const)
}

/**
 * Lays the short records' plot out for the departure `part` on a column
 * `width` pixels wide, every departure above zero reached on a log axis with
 * room either side, the title and the words under the axis across taking a
 * second line each on a narrow column.
 */
function laidOut(part: tidal.Part, width: number): Laid {
  const values = tides.SHORT.map(row => row[part]).filter(value => value > 0)
  const [lo, hi] = [Math.min(...values) / 1.3, Math.max(...values) * 1.3]
  const days   = tides.LENGTHS.map(length => length.days)
  const narrow = width < 480
  const tall   = narrow ? tidal.FRAME.tall + 28 : tidal.FRAME.tall
  const bottom = tall - tidal.FRAME.bottom - (narrow ? 14 : 0)
  const top    = narrow ? tidal.FRAME.top + 14 : tidal.FRAME.top
  const x      = (day: number): number => svg.lerp(tidal.FRAME.left + 10, width - tidal.FRAME.right - 30, day / Math.max(...days))
  const y      = tidal.logged(lo, hi, bottom, top)
  return { bottom, hi, lo, tall, top, width, x, y }
}

/**
 * Draws the short records' plot as `laid` sets it out for the departure
 * `part`, the length at `shown` ringed under a guide, through the plot
 * `scrub` steps across.
 */
function plotted(laid: Laid, part: tidal.Part, scrub: Scrub, shown: number | null): VNode {
  const { bottom, hi, lo, tall, top, width, x, y } = laid
  return (
    <svg {...scrub.plot} viewBox={`0 0 ${width} ${tall}`}>
      {top === tidal.FRAME.top
        ? titled(TITLE.join(' '), tidal.FRAME.left, width - tidal.FRAME.right)
        : TITLE.map((line, at) => (
          <text class={PARTS.heading()} data-part='title' text-anchor='middle' x={svg.fmt((tidal.FRAME.left + width - tidal.FRAME.right) / 2)} y={14 + at * 15}>{line}</text>
        ))}
      {tidal.logGrid(tidal.logTicks(lo, hi), y, tidal.FRAME.left, width - tidal.FRAME.right)}
      <text class={LOOK.label()} text-anchor='middle' transform={`rotate(-90 13 ${(top + bottom) / 2})`} x={13} y={(top + bottom) / 2}>
        {`Typical error (RMS), ${tidal.PARTED[part].word}`}
      </text>
      {shown === null ? null : <path class={PARTS.guide()} d={svg.plumb(x(tides.LENGTHS[shown]!.days), top, bottom)} data-part='guide' />}
      {tides.CONSTITUENTS.map(name => {
        const points = tides.LENGTHS.map(length => [x(length.days), y(length.values[name]![part])] as svg.Point)
        return (
          <g data-part='constituent'>
            <path class={tidal.HUES[name]!.pen} d={svg.trail(points)} fill='none' />
            {points.map(([left, up], index) => <circle class={tidal.HUES[name]!.fill} cx={svg.fmt(left)} cy={svg.fmt(up)} r={index === shown ? 4.5 : 2.8} />)}
          </g>
        )
      })}
      {ends(tides.CONSTITUENTS.map(name => [name, y(tides.LENGTHS.at(-1)!.values[name]![part])] as const)).map(([name, up]) => (
        <text class={['font-text text-13 font-600', tidal.HUES[name]!.fill]} data-part='end' x={svg.fmt(x(tides.LENGTHS.at(-1)!.days) + 8)} y={svg.fmt(up + 4)}>{name}</text>
      ))}
      {tides.LENGTHS.map(length => <path class={PARTS.zero()} d={svg.plumb(x(length.days), bottom, bottom + 7)} data-part='gauge' />)}
      {[0, 500, 1000, 1500].map(day => (
        <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(day))} y={bottom + 22}>{day.toLocaleString('en-US')}</text>
      ))}
      {(top === tidal.FRAME.top ? [ACROSS.join(', ')] : ACROSS).map((line, at, lines) => (
        <text class={LOOK.label()} data-part='across' text-anchor='middle' x={(tidal.FRAME.left + width - tidal.FRAME.right) / 2} y={tall - 6 - (lines.length - 1 - at) * 14}>{line}</text>
      ))}
    </svg>
  )
}

/**
 * What a reached record length reads out, its days, its gauges, and each
 * constituent's departure, or how to reach one.
 */
function readLength(index: number | null, part: tidal.Part): string {
  if (index === null) return 'Point at the plot, or move to it with the Tab key and step with the arrow keys, to read a record length.'
  const length = tides.LENGTHS[index]!
  const unit   = tidal.PARTED[part].unit
  return `${length.days.toLocaleString('en-US')} days, ${length.gauges.join(' and ')}, ${length.stretches} stretches: `
    + tides.CONSTITUENTS.map(name => `${name} ${figure(length.values[name]![part])} ${unit}`).join(', ')
}
