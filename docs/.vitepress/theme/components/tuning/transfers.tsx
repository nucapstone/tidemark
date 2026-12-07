import { markKey }    from '@tidemark/kit/chrome'
import * as svg       from '@tidemark/kit/drawing'
import { type VNode, defineComponent } from 'vue'

import { figure }                    from '../../../lib/shared/common/lengths.ts'
import * as tuning                   from '../../../lib/shared/tuning/transfers.ts'
import { LOOK, sketched, useColumn } from '../../shared/drawn.tsx'

/**
 * The classes each part of the panels takes.
 */
const PARTS = {
  band      : 'veil-celadon-shown/16',
  bandEdge  : 'pen-celadon-shown',
  grid      : 'pen-grid',
  head      : 'fill-quiet text-13 font-500',
  pick      : 'fill-none stroke-ink stroke-2',
  pickLabel : 'fill-ink font-numerals text-11 tracking-0.1 uppercase'
}

/**
 * The pixels the score labels take at the left of the panels, the gap between
 * two panels side by side, and the room each panel's name takes above it.
 */
const ROOM = { gap: 14, head: 22, left: 48 }

/**
 * The margin's band across one panel, from the best score to the best plus
 * its standard error.
 */
function margin(left: number, right: number, y: (cm: number) => number): VNode[] {
  const [top, bottom] = [y(tuning.PICK.margin), y(tuning.PICK.best)]
  return [
    <rect class={PARTS.band} height={svg.fmt(bottom - top)} width={svg.fmt(right - left)} x={svg.fmt(left)} y={svg.fmt(top)} />,
    <path class={PARTS.bandEdge} d={`${svg.level(top, left, right)} ${svg.level(bottom, left, right)}`} />
  ]
}

/**
 * The key to the panels' marks.
 */
const KEY = [
  {
    mark : sketched([<path class='pen-ink stroke-1.5' d={svg.plumb(10, 3, 17)} />, <circle class='fill-ink' cx={10} cy={10} r={4} />]),
    name : 'Best setting at the radius, with its standard error'
  },
  { mark: sketched([<rect class={PARTS.band} height={10} width={16} x={2} y={5} />]), name: 'Margin, the best plus its standard error' },
  { mark: sketched([<circle class={PARTS.pick} cx={10} cy={10} r={6} />]), name: 'The setting the sweep picks' }
]

/**
 * How the panels lay out across the column: whether they stack, the width
 * and the height of each, and the rows they take.
 */
interface Layout {
  readonly narrow : boolean
  readonly rows   : number
  readonly tall   : number
  readonly wide   : number
}

/**
 * The panel of one transfer, the `index`th, holding its best held-out score
 * at every radius with its standard error over the margin, scored up the
 * left of the first panel in a row and the radius read under the last row,
 * with the pick ringed where it reads this transfer.
 */
function panel(transfer: tuning.Transfer, index: number, { narrow, rows, tall, wide }: Layout): VNode {
  const [row, col] = narrow ? [index, 0] : [0, index]
  const top   = row * (tall + ROOM.head + 10) + ROOM.head
  const left  = ROOM.left + col * (wide + ROOM.gap)
  const { high, low } = tuning.SCORES
  const y     = (cm: number): number => svg.lerp(top + tall, top + 6, (cm - low) / (high - low))
  const x     = (km: number): number => svg.lerp(left + 6, left + wide - 6, km / (tuning.WIDEST + 2.5))
  const at    = (one: { radius_m: number }): number => x(one.radius_m / 1000)
  const bests = tuning.bestsOf(transfer)
  const hue   = tuning.HUES[transfer]
  const pick  = tuning.PICK
  return (
    <g data-transfer={transfer}>
      <text class={PARTS.head} x={svg.fmt(left)} y={top - 8}>{tuning.NAMES[transfer]}</text>
      {margin(left, left + wide, y)}
      {svg.range(tuning.SCORES.low, tuning.SCORES.high, 1).flatMap(tick => {
        const grid = <path class={PARTS.grid} d={svg.level(y(tick), left, left + wide)} />
        return narrow || col === 0
          ? [grid, <text class={LOOK.label()} text-anchor='end' x={svg.fmt(left - 6)} y={svg.fmt(y(tick) + 4)}>{`${tick} cm`}</text>]
          : [grid]
      })}
      {!narrow || index === rows - 1
        ? [20, tuning.WIDEST].map(km => <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(km))} y={top + tall + 16}>{`${km} km`}</text>)
        : []}
      <path class={[hue.pen, 'fill-none stroke-2']} d={svg.trail(bests.map(one => [at(one), y(one.rms)]))} />
      {bests.flatMap(one => [
        <path class={[hue.pen, 'stroke-1.5']} d={svg.plumb(at(one), y(one.rms + one.error), y(one.rms - one.error))} />,
        <circle class={[hue.fill, 'stroke-2 stroke-raised']} cx={svg.fmt(at(one))} cy={svg.fmt(y(one.rms))} r={4} />
      ])}
      {transfer === pick.transfer
        ? [<circle class={PARTS.pick} cx={svg.fmt(at(pick))} cy={svg.fmt(y(pick.rms))} data-part='pick' r={8} />]
        : []}
    </g>
  )
}

/**
 * One panel per transfer, each drawing the best held-out score under that
 * transfer at every radius the grid reads beside it, with its standard
 * error, on one score axis every panel shares, over the margin, with the
 * setting the sweep picks ringed on its transfer's panel. The panels stand
 * side by side on a wide column and one above another on a phone.
 */
export const TransferPanels = defineComponent({
  setup() {
    const column = useColumn()
    return () => {
      const narrow = column.narrow.value
      const width  = column.across.value
      const across = narrow ? 1 : tuning.TRANSFERS.length
      const layout = {
        narrow,
        rows : narrow ? tuning.TRANSFERS.length : 1,
        tall : narrow ? 150 : 230,
        wide : (width - ROOM.left - ROOM.gap * across) / across
      }
      const height = layout.rows * (layout.tall + ROOM.head) + (layout.rows - 1) * 10 + 46
      return (
        <div class={LOOK.base()}>
          <div class='flex justify-end'>{markKey('static flex-row', KEY)}</div>
          <div class={LOOK.chart()} ref={element => { column.box.value = element as HTMLElement | undefined }}>
            <svg aria-label='Each transfer’s best held-out score at every radius' class={LOOK.drawing()} data-part='panels' viewBox={`0 0 ${width} ${height}`}>
              {tuning.TRANSFERS.map((transfer, index) => panel(transfer, index, layout))}
              <text class={PARTS.pickLabel} data-part='readout' x={4} y={height - 4}>
                {`Pick ${figure(tuning.PICK.rms)} cm, margin ${figure(tuning.PICK.margin)} cm`}
              </text>
            </svg>
          </div>
        </div>
      )
    }
  }
})
