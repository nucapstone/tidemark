import { WORDS, everyValue }           from '@tidemark/kit/chrome'
import * as svg                        from '@tidemark/kit/drawing'
import { type VNode, defineComponent } from 'vue'

import { figure }          from '../../../lib/shared/common/lengths.ts'
import * as tides          from '../../../lib/shared/findings/tides.ts'
import { LOOK, useColumn } from '../../shared/drawn.tsx'
import { tableOf }         from './figure.tsx'
import { PARTS, titled }   from './parts.tsx'
import * as tidal          from './tidal.tsx'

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
    return () => {
      const narrow = column.narrow.value
      const width  = narrow ? column.across.value - 20 : (column.across.value - 34) / 2
      return (
        <div>
          {slots.default?.()}
          <div class={PARTS.base()}>
            {tidal.constituentKey()}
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

/**
 * Draws the panel of the fit less NOAA in the departure `part` on a plate
 * `width` pixels wide, a row for each station with a dot for each constituent
 * about a zero line on an axis reaching past the widest departure.
 */
function panel(part: tidal.Part, width: number): VNode {
  const reach = Math.ceil(Math.max(...tides.CHECKED.map(row => Math.abs(row[part]))) * 1.15)
  const left  = 6
  const step  = 40
  const top   = 34
  const tall  = top + tides.STATIONS.length * step + 30
  const x     = (value: number): number => svg.lerp(left + 8, width - 14, (value + reach) / (2 * reach))
  const ticks = svg.range(-reach, reach, reach > 4 ? 2 : 1)
  const named = tidal.PARTED[part]
  return (
    <svg aria-label={`The fit less NOAA, ${named.title.toLowerCase()}`} class={LOOK.drawing()} role='img' viewBox={`0 0 ${width} ${tall}`}>
      {titled(`${named.title}, fit less NOAA, ${named.word}`, left, width - 14)}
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
              <circle class={tidal.HUES[row.constituent]!.fill} cx={svg.fmt(x(row[part]))} cy={svg.fmt(y)} r={4}>
                <title>{`${station} ${row.constituent}: ${figure(row[part], { places: part === 'phase' ? 2 : 1, signed: true })} ${named.unit}`}</title>
              </circle>
            ))}
          </g>
        )
      })}
    </svg>
  )
}
