import { Reach, WORDS, everyValue, markKey }          from '@tidemark/kit/chrome'
import * as svg                                       from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref } from 'vue'

import { figure }                    from '../../../lib/shared/common/lengths.ts'
import * as tides                    from '../../../lib/shared/findings/tides.ts'
import { LOOK, sketched, useColumn } from '../../shared/drawn.tsx'
import { tableOf }                   from './figure.tsx'
import { PARTS, Scrub, titled }      from './parts.tsx'
import * as tidal                    from './tidal.tsx'

/**
 * Where the gap plot lays its gaps out on a column `width` pixels wide, the
 * plot's bottom, the misses its log axis reaches from `lo` to `hi`, and where
 * a gap's length and a miss each stand.
 */
interface Laid {
  bottom : number
  hi     : number
  lo     : number
  width  : number
  x      : (hours: number) => number
  y      : (value: number) => number
}

/**
 * The two readings across a gap, through the tide and along the straight
 * line.
 */
const READINGS = [
  { fill: 'fill-toronto-shown', key: 'tide', name: 'Tide reading', pen: 'pen-toronto-shown stroke-2' },
  { fill: 'fill-cashmere-shown', key: 'line', name: 'Straight line', pen: 'pen-cashmere-shown stroke-2 dash-guide' }
] as const

/**
 * The root-mean-square miss of a reading across a hidden gap against the
 * gap's length, through the tide and along the straight line, both axes
 * logarithmic, the gap a reader reaches reading out both misses, over every
 * value folded shut as a table.
 */
export const GapMiss = defineComponent({
  name  : 'GapMiss',
  slots : WORDS,

  setup(_, { slots }) {
    const column = useColumn()
    const reach  = new Reach<number | null>(ref(null))
    const laid   = computed(() => laidOut(column.across.value))
    const scrub  = new Scrub(computed({ get: () => reach.picked.value ?? 0, set: index => { reach.picked.value = index } }), {
      across    : true,
      hold      : index => { reach.hold(index) },
      label     : 'The gap length the figure reads out, stepped with the arrow keys',
      marks     : computed(() => tides.GAPS.map((gap, index) => [index, [laid.value.x(gap.hours), laid.value.y(gap.tide)]] as const)),
      release   : reach.release,
      valueText : readGap
    })
    return () => {
      const shown = reach.shown.value
      return (
        <div>
          {slots.default?.()}
          <div class={PARTS.base()}>
            <div class={PARTS.controls()}>
              {markKey(PARTS.key(), READINGS.map(reading => ({
                mark : sketched([<path class={reading.pen} d={svg.level(10, 2, 18)} />, <circle class={reading.fill} cx={10} cy={10} r={3.5} />]),
                name : reading.name
              })))}
            </div>
            <p aria-live='polite' class={PARTS.readout()} data-part='readout'>{readGap(shown)}</p>
            <div class={LOOK.chart()} data-visual='tide-gaps' ref={column.box}>
              {plotted(laid.value, scrub, shown)}
            </div>
            {everyValue(() => tableOf(['Gap', 'Stretches', 'Tide reading', 'Straight line'],
              tides.GAPS.map(gap => [tides.gapNamed(gap.hours), gap.trials.toLocaleString('en-US'), figure(gap.tide), figure(gap.line)])))}
          </div>
        </div>
      )
    }
  }
})

/**
 * Lays the gap plot out on a column `width` pixels wide, every gap's length
 * and both readings' misses reached on log axes with room either side.
 */
function laidOut(width: number): Laid {
  const misses = tides.GAPS.flatMap(gap => [gap.tide, gap.line])
  const hours  = tides.GAPS.map(gap => gap.hours)
  const bottom = tidal.FRAME.tall - tidal.FRAME.bottom
  const [lo, hi] = [Math.min(...misses) / 1.4, Math.max(...misses) * 1.4]
  return {
    bottom, hi, lo, width,
    x : tidal.logged(Math.min(...hours) / 1.3, Math.max(...hours) * 1.3, tidal.FRAME.left + 6, width - tidal.FRAME.right - 6),
    y : tidal.logged(lo, hi, bottom, tidal.FRAME.top)
  }
}

/**
 * Draws the gap plot as `laid` sets it out, the gap at `shown` ringed under a
 * guide, every other gap's length named on a narrow column, through the plot
 * `scrub` steps across.
 */
function plotted(laid: Laid, scrub: Scrub, shown: number | null): VNode {
  const { bottom, hi, lo, width, x, y } = laid
  const step = width < 480 ? 2 : 1
  return (
    <svg {...scrub.plot} viewBox={`0 0 ${width} ${tidal.FRAME.tall}`}>
      {titled('Miss across a hidden gap', tidal.FRAME.left, width - tidal.FRAME.right)}
      {tidal.logGrid(tidal.logTicks(lo, hi), y, tidal.FRAME.left, width - tidal.FRAME.right)}
      <text class={LOOK.label()} text-anchor='middle' transform={`rotate(-90 13 ${(tidal.FRAME.top + bottom) / 2})`} x={13} y={(tidal.FRAME.top + bottom) / 2}>RMS miss, cm</text>
      {shown === null ? null : <path class={PARTS.guide()} d={svg.plumb(x(tides.GAPS[shown]!.hours), tidal.FRAME.top, bottom)} data-part='guide' />}
      {READINGS.map(reading => {
        const points = tides.GAPS.map(gap => [x(gap.hours), y(gap[reading.key])] as svg.Point)
        return (
          <g data-part='reading'>
            <path class={reading.pen} d={svg.trail(points)} fill='none' />
            {points.map(([left, up], index) => <circle class={reading.fill} cx={svg.fmt(left)} cy={svg.fmt(up)} r={index === shown ? 4.5 : 3} />)}
            <text class={[LOOK.label(), reading.fill]} data-part='end' text-anchor='end' x={svg.fmt(points.at(-1)![0])} y={svg.fmt(points.at(-1)![1] + (reading.key === 'tide' ? -10 : 18))}>{reading.name}</text>
          </g>
        )
      })}
      {tides.GAPS.map((gap, index) => index % step === 0
        ? <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(gap.hours))} y={bottom + 18}>{tides.gapNamed(gap.hours)}</text>
        : null)}
      <text class={LOOK.label()} text-anchor='middle' x={(tidal.FRAME.left + width - tidal.FRAME.right) / 2} y={tidal.FRAME.tall - 6}>gap length</text>
    </svg>
  )
}

/**
 * What a reached gap reads out, its length, the stretches behind it, and
 * both misses, or how to reach one.
 */
function readGap(index: number | null): string {
  if (index === null) return 'Point at the plot, or move to it with the Tab key and step with the arrow keys, to read a gap.'
  const gap = tides.GAPS[index]!
  return `${tides.gapNamed(gap.hours)} gap, ${gap.trials.toLocaleString('en-US')} stretches: tide reading ${figure(gap.tide)} cm, straight line ${figure(gap.line)} cm`
}
