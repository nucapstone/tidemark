import { Reach, WORDS, everyValue, keyTiles, markKey } from '@tidemark/kit/chrome'
import { Choice }                                     from '@tidemark/kit/controls'
import * as svg                                       from '@tidemark/kit/drawing'
import { tv }                                         from 'tailwind-variants/lite'
import { type VNode, computed, defineComponent, ref } from 'vue'

import { figure }                    from '../../../lib/shared/common/lengths.ts'
import * as tides                    from '../../../lib/shared/findings/tides.ts'
import { LOOK, sketched, useColumn } from '../../shared/drawn.tsx'
import { tableOf }                   from './figure.tsx'
import { PARTS, Scrub, titled }      from './parts.tsx'

/**
 * The hue each constituent takes, in the order of the chart series, each the
 * shade that clears the non-text ratio on both schemes, and the color its tile
 * in the key washes in when a reader reaches it.
 */
const HUES: Readonly<Record<string, { color: string, fill: string, pen: string }>> = Object.fromEntries(([
  ['fill-toronto-shown', 'pen-toronto-shown stroke-1.5', 'var(--color-toronto-shown)'],
  ['fill-cashmere-shown', 'pen-cashmere-shown stroke-1.5', 'var(--color-cashmere-shown)'],
  ['fill-celadon-shown', 'pen-celadon-shown stroke-1.5', 'var(--color-celadon-shown)'],
  ['fill-ube-shown', 'pen-ube-shown stroke-1.5', 'var(--color-ube-shown)'],
  ['fill-seacaller-shown', 'pen-seacaller-shown stroke-1.5', 'var(--color-seacaller-shown)']
] as const).map(([fill, pen, color], at) => [tides.CONSTITUENTS[at]!, { color, fill, pen }]))

/**
 * The key's parts, a row of tiles no taller than their marks, three across
 * on a wide column and one under the next on a narrow one, each naming its
 * constituent over what raises it and its period.
 */
const KEYED = tv({
  slots: {
    box   : '@container',
    drawn : '*:size-24',
    head  : 'font-text text-15/1.25 font-600 text-ink',
    tile  : 'flex-row items-center gap-4 p-4',
    tiles : 'my-0 grid-cols-3 gap-6 @max-600:grid-cols-1',
    told  : 'm-0 text-13/1.35',
    well  : 'h-36 w-40',
    words : 'min-w-0 px-6 py-2'
  }
})()

/**
 * The key to the constituents' marks, a tile for each naming the
 * constituent, what raises it, and its period beside a dot on a short run of
 * its line, every tile standing at once.
 */
const constituentKey = (): VNode => (
  <div class={KEYED.box()}>
    {keyTiles(tides.CONSTITUENTS.map(name => ({
      drawn : `<svg viewBox="0 0 20 20" aria-hidden="true"><path class="${HUES[name]!.pen}" d="${svg.level(10, 2, 18)}"/><circle class="${HUES[name]!.fill}" cx="10" cy="10" r="3.5"/></svg>`,
      entry : name,
      hue   : HUES[name]!.color,
      name  : <span>{name}</span>,
      told  : tides.describedOf(name),
      class : KEYED.tile()
    })), undefined, { drawn: KEYED.drawn(), head: KEYED.head(), tiles: KEYED.tiles(), told: KEYED.told(), well: KEYED.well(), words: KEYED.words() })}
  </div>
)

/**
 * Where a plot sits inside its drawing, in pixels from each edge, and its
 * height.
 */
const FRAME = { bottom: 46, left: 48, right: 14, tall: 280, top: 30 }

/**
 * The values from `lo` to `hi` a log axis marks, each 1, 2, or 5 times a
 * power of ten.
 */
const logTicks = (lo: number, hi: number): number[] =>
  svg.range(Math.floor(Math.log10(lo)), Math.ceil(Math.log10(hi)), 1)
    .flatMap(power => [1, 2, 5].map(step => step * 10 ** power))
    .filter(value => value >= lo && value <= hi)

/**
 * Places `value` on a log axis from `lo` to `hi` across `from` to `to`
 * pixels.
 */
const logged = (lo: number, hi: number, from: number, to: number) => (value: number): number =>
  svg.lerp(from, to, (Math.log(value) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)))

/**
 * Gridlines across a log axis, each value set at the plot's left edge.
 */
const logGrid = (ticks: readonly number[], y: (value: number) => number, left: number, right: number): VNode[] =>
  ticks.flatMap(value => [
    <path class={PARTS.grid()} d={svg.level(y(value), left, right)} />,
    <text class={LOOK.label()} text-anchor='end' x={left - 6} y={svg.fmt(y(value) + 4)}>{figure(value, { trimmed: true })}</text>
  ])

/**
 * Which departure a reader reads, the amplitude's or the phase's.
 */
type Part = 'amplitude' | 'phase'

/**
 * The name of each departure, its unit as a symbol, and its unit in words.
 */
const PARTED: Readonly<Record<Part, { title: string, unit: string, word: string }>> = {
  amplitude : { title: 'Wave height', unit: 'mm', word: 'mm' },
  phase     : { title: 'Timing', unit: '°', word: 'degrees' }
}

/**
 * The title over the short records' plot, split where a narrow column sets
 * it on two lines.
 */
const TITLE = ['How far a short record’s fit', 'sits from NOAA’s'] as const

/**
 * The words under the short records' axis across, split where a narrow column
 * sets them on two lines.
 */
const ACROSS = ['record length, days', 'each tick a gauge'] as const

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
    const part   = ref<Part>('amplitude')
    const choice = new Choice(part, ['amplitude', 'phase'] as const)
    const reach  = new Reach<number | null>(ref(null))
    const laid   = computed(() => {
      const width  = column.across.value
      const values = tides.SHORT.map(row => row[part.value]).filter(value => value > 0)
      const [lo, hi] = [Math.min(...values) / 1.3, Math.max(...values) * 1.3]
      const days   = tides.LENGTHS.map(length => length.days)
      const narrow = width < 480
      const tall   = narrow ? FRAME.tall + 28 : FRAME.tall
      const bottom = tall - FRAME.bottom - (narrow ? 14 : 0)
      const top    = narrow ? FRAME.top + 14 : FRAME.top
      const x      = (day: number): number => svg.lerp(FRAME.left + 10, width - FRAME.right - 30, day / Math.max(...days))
      const y      = logged(lo, hi, bottom, top)
      return { bottom, hi, lo, tall, top, width, x, y }
    })
    const scrub  = new Scrub(computed({ get: () => reach.picked.value ?? 0, set: index => { reach.picked.value = index } }), {
      across    : true,
      hold      : index => { reach.hold(index) },
      label     : 'The record length the figure reads out, stepped with the arrow keys',
      marks     : computed(() => tides.LENGTHS.map((length, index) => [index, [laid.value.x(length.days), laid.value.y(length.values[tides.CONSTITUENTS[0]!]![part.value])]] as const)),
      release   : reach.release,
      valueText : index => readLength(index, part.value)
    })
    return () => {
      const { bottom, hi, lo, tall, top, width, x, y } = laid.value
      const shown = reach.shown.value
      return (
        <div>
          {slots.default?.()}
          <div class={PARTS.base()}>
            <div class={PARTS.controls()}>
              {choice.pills('Departure', option => PARTED[option].title)}
            </div>
            {constituentKey()}
            <p aria-live='polite' class={PARTS.readout()} data-part='readout'>{readLength(shown, part.value)}</p>
            <div class={LOOK.chart()} data-visual='tide-short' ref={column.box}>
              <svg {...scrub.plot} viewBox={`0 0 ${width} ${tall}`}>
                {top === FRAME.top
                  ? titled(TITLE.join(' '), FRAME.left, width - FRAME.right)
                  : TITLE.map((line, at) => (
                    <text class={PARTS.heading()} data-part='title' text-anchor='middle' x={svg.fmt((FRAME.left + width - FRAME.right) / 2)} y={14 + at * 15}>{line}</text>
                  ))}
                {logGrid(logTicks(lo, hi), y, FRAME.left, width - FRAME.right)}
                <text class={LOOK.label()} text-anchor='middle' transform={`rotate(-90 13 ${(top + bottom) / 2})`} x={13} y={(top + bottom) / 2}>
                  {`Typical error (RMS), ${PARTED[part.value].word}`}
                </text>
                {shown === null ? null : <path class={PARTS.guide()} d={svg.plumb(x(tides.LENGTHS[shown]!.days), top, bottom)} data-part='guide' />}
                {tides.CONSTITUENTS.map(name => {
                  const points = tides.LENGTHS.map(length => [x(length.days), y(length.values[name]![part.value])] as svg.Point)
                  return (
                    <g data-part='constituent'>
                      <path class={HUES[name]!.pen} d={svg.trail(points)} fill='none' />
                      {points.map(([left, up], index) => <circle class={HUES[name]!.fill} cx={svg.fmt(left)} cy={svg.fmt(up)} r={index === shown ? 4.5 : 2.8} />)}
                    </g>
                  )
                })}
                {ends(tides.CONSTITUENTS.map(name => [name, y(tides.LENGTHS.at(-1)!.values[name]![part.value])] as const)).map(([name, up]) => (
                  <text class={['font-text text-13 font-600', HUES[name]!.fill]} data-part='end' x={svg.fmt(x(tides.LENGTHS.at(-1)!.days) + 8)} y={svg.fmt(up + 4)}>{name}</text>
                ))}
                {tides.LENGTHS.map(length => <path class={PARTS.zero()} d={svg.plumb(x(length.days), bottom, bottom + 7)} data-part='gauge' />)}
                {[0, 500, 1000, 1500].map(day => (
                  <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(day))} y={bottom + 22}>{day.toLocaleString('en-US')}</text>
                ))}
                {(top === FRAME.top ? [ACROSS.join(', ')] : ACROSS).map((line, at, lines) => (
                  <text class={LOOK.label()} data-part='across' text-anchor='middle' x={(FRAME.left + width - FRAME.right) / 2} y={tall - 6 - (lines.length - 1 - at) * 14}>{line}</text>
                ))}
              </svg>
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
  const sorted = [...at].sort((one, other) => one[1] - other[1])
  const placed = sorted.reduce<(readonly [string, number])[]>((laid, [name, up]) =>
    [...laid, [name, Math.max(up, (laid.at(-1)?.[1] ?? -Infinity) + 19)] as const], [])
  const over = Math.max(0, (placed.at(-1)?.[1] ?? 0) - Math.max(...at.map(([, up]) => up)))
  return placed.map(([name, up]) => [name, up - over / 2] as const)
}

/**
 * What a reached record length reads out, its days, its gauges, and each
 * constituent's departure, or how to reach one.
 */
function readLength(index: number | null, part: Part): string {
  if (index === null) return 'Point at the plot, or move to it with the Tab key and step with the arrow keys, to read a record length.'
  const length = tides.LENGTHS[index]!
  const unit   = PARTED[part].unit
  return `${length.days.toLocaleString('en-US')} days, ${length.gauges.join(' and ')}, ${length.stretches} stretches: `
    + tides.CONSTITUENTS.map(name => `${name} ${figure(length.values[name]![part])} ${unit}`).join(', ')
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
    const laid   = computed(() => {
      const width  = column.across.value
      const misses = tides.GAPS.flatMap(gap => [gap.tide, gap.line])
      const hours  = tides.GAPS.map(gap => gap.hours)
      const bottom = FRAME.tall - FRAME.bottom
      const [lo, hi] = [Math.min(...misses) / 1.4, Math.max(...misses) * 1.4]
      return {
        bottom, hi, lo, width,
        x : logged(Math.min(...hours) / 1.3, Math.max(...hours) * 1.3, FRAME.left + 6, width - FRAME.right - 6),
        y : logged(lo, hi, bottom, FRAME.top)
      }
    })
    const scrub  = new Scrub(computed({ get: () => reach.picked.value ?? 0, set: index => { reach.picked.value = index } }), {
      across    : true,
      hold      : index => { reach.hold(index) },
      label     : 'The gap length the figure reads out, stepped with the arrow keys',
      marks     : computed(() => tides.GAPS.map((gap, index) => [index, [laid.value.x(gap.hours), laid.value.y(gap.tide)]] as const)),
      release   : reach.release,
      valueText : readGap
    })
    return () => {
      const { bottom, hi, lo, width, x, y } = laid.value
      const shown = reach.shown.value
      const step  = width < 480 ? 2 : 1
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
              <svg {...scrub.plot} viewBox={`0 0 ${width} ${FRAME.tall}`}>
                {titled('Miss across a hidden gap', FRAME.left, width - FRAME.right)}
                {logGrid(logTicks(lo, hi), y, FRAME.left, width - FRAME.right)}
                <text class={LOOK.label()} text-anchor='middle' transform={`rotate(-90 13 ${(FRAME.top + bottom) / 2})`} x={13} y={(FRAME.top + bottom) / 2}>RMS miss, cm</text>
                {shown === null ? null : <path class={PARTS.guide()} d={svg.plumb(x(tides.GAPS[shown]!.hours), FRAME.top, bottom)} data-part='guide' />}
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
                <text class={LOOK.label()} text-anchor='middle' x={(FRAME.left + width - FRAME.right) / 2} y={FRAME.tall - 6}>gap length</text>
              </svg>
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
 * What a reached gap reads out, its length, the stretches behind it, and
 * both misses, or how to reach one.
 */
function readGap(index: number | null): string {
  if (index === null) return 'Point at the plot, or move to it with the Tab key and step with the arrow keys, to read a gap.'
  const gap = tides.GAPS[index]!
  return `${tides.gapNamed(gap.hours)} gap, ${gap.trials.toLocaleString('en-US')} stretches: tide reading ${figure(gap.tide)} cm, straight line ${figure(gap.line)} cm`
}

/**
 * The fit less NOAA at each station, one row for each station with a dot for
 * each constituent on either side of a zero line, its name in a band over the
 * row that the gridlines, drawn as short ticks across each row, leave clear, one panel for the
 * amplitude in millimeters and one for the phase in degrees, side by side on
 * a wide column and stacked on a narrow one, over every value folded shut as
 * a table.
 */
export const NoaaCheck = defineComponent({
  name  : 'NoaaCheck',
  slots : WORDS,

  setup(_, { slots }) {
    const column = useColumn()
    const panel  = (part: Part, width: number): VNode => {
      const reach = Math.ceil(Math.max(...tides.CHECKED.map(row => Math.abs(row[part]))) * 1.15)
      const left  = 6
      const step  = 40
      const top   = 34
      const tall  = top + tides.STATIONS.length * step + 30
      const x     = (value: number): number => svg.lerp(left + 8, width - 14, (value + reach) / (2 * reach))
      const ticks = svg.range(-reach, reach, reach > 4 ? 2 : 1)
      return (
        <svg aria-label={`The fit less NOAA, ${PARTED[part].title.toLowerCase()}`} class={LOOK.drawing()} role='img' viewBox={`0 0 ${width} ${tall}`}>
          {titled(`${PARTED[part].title}, fit less NOAA, ${PARTED[part].word}`, left, width - 14)}
          {ticks.map(tick => [
            <path class={tick === 0 ? PARTS.zero() : PARTS.grid()} d={svg.plumb(x(tick), tall - 30, tall - 24)} />,
            <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(tick))} y={tall - 10}>{figure(tick, { signed: tick !== 0, trimmed: true })}</text>
          ])}
          {tides.STATIONS.map((station, at) => {
            const y = top + at * step + step / 2
            return (
              <g data-part='station'>
                <text class={LOOK.named()} x={left + 8} y={svg.fmt(y - 9)}>{station}</text>
                <path class={PARTS.grid()} d={svg.level(y, left + 8, width - 14)} />
                {ticks.map(tick => <path class={tick === 0 ? PARTS.zero() : PARTS.grid()} d={svg.plumb(x(tick), y - 6, y + 6)} data-part='tick' />)}
                {tides.CHECKED.filter(row => row.label === station).map(row => (
                  <circle class={HUES[row.constituent]!.fill} cx={svg.fmt(x(row[part]))} cy={svg.fmt(y)} r={4}>
                    <title>{`${station} ${row.constituent}: ${figure(row[part], { places: part === 'phase' ? 2 : 1, signed: true })} ${PARTED[part].unit}`}</title>
                  </circle>
                ))}
              </g>
            )
          })}
        </svg>
      )
    }
    return () => {
      const narrow = column.narrow.value
      const width  = narrow ? column.across.value - 20 : (column.across.value - 34) / 2
      return (
        <div>
          {slots.default?.()}
          <div class={PARTS.base()}>
            {constituentKey()}
            <div class={[LOOK.chart(), 'px-10 py-10', narrow ? 'grid gap-12' : 'grid grid-cols-2 gap-14']} data-visual='tide-check' ref={column.box}>
              {panel('amplitude', width)}
              {panel('phase', width)}
            </div>
            {everyValue(() => tableOf(['Station', 'Constituent', 'Amplitude, mm', 'Phase, °'],
              tides.CHECKED.map(row => [row.label, row.constituent, figure(row.amplitude, { signed: true }), figure(row.phase, { places: 2, signed: true })])))}
          </div>
        </div>
      )
    }
  }
})
