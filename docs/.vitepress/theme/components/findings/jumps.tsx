import { WORDS, markKey } from '@tidemark/kit/chrome'
import { Choice }          from '@tidemark/kit/controls'
import * as svg            from '@tidemark/kit/drawing'
import { type Ref, type VNode, computed, defineComponent, ref, watch } from 'vue'

import { centimeters }      from '../../../lib/shared/common/lengths.ts'
import * as jumps           from '../../../lib/shared/findings/jumps.ts'
import { GLIDE, type Figure, cardOf, figureOf, footOf, litAt, pressOf, useFigure } from '../../shared/cards.tsx'
import { LOOK, sketched }   from '../../shared/drawn.tsx'
import { STATION, pickOf }  from '../../shared/picks.ts'
import { PARTS }            from './parts.tsx'

/**
 * One row of a card, the jump at one gauge or across every gauge with the
 * correction applied and left out, either empty where too few passes reach
 * both sides.
 */
interface Row {
  readonly applied : jumps.Jump | undefined
  readonly change  : string
  readonly leftOut : jumps.Jump | undefined
  readonly station : string | null
}

/**
 * The parts each series of a row takes, the correction applied in Celadon
 * above the row's middle and left out in Apricot below it.
 */
const SERIES = [
  { bar: PARTS.northBar(), corrected: true, lift: -4, point: PARTS.north() },
  { bar: PARTS.leftOutBar(), corrected: false, lift: 4, point: PARTS.leftOut() }
] as const

/**
 * The key of the row a jump belongs to, its change and its gauge.
 */
const keyOf = (jump: jumps.Jump): string => `${jump.change}\n${jump.station ?? ''}`

/**
 * The rows of `product` grouping each jump `held` keeps, in the order the
 * jumps file keeps them, so the row across every gauge comes ahead of each
 * gauge's.
 */
function rowsOf(product: string, held: (jump: jumps.Jump) => boolean): Row[] {
  const kept = jumps.inProduct(product).filter(held)
  return [...Map.groupBy(kept, keyOf).values()].map(group => {
    const of = (corrected: boolean) => group.find(jump => jump.corrected === corrected)
    return { applied: of(true), change: group[0]!.change, leftOut: of(false), station: group[0]!.station }
  })
}

/**
 * The jump a row's window and passes are read from, the one with the
 * correction applied, or the one left out where the other is empty.
 */
const heldOf = (row: Row): jumps.Jump => (row.applied ?? row.leftOut)!

/**
 * The headline row of each change, the jump across every gauge for a switch
 * in SWOT's processing and the jump at each gauge it touches for a change to
 * a gauge's sensor.
 */
const headlinesOf = (product: string): Row[] =>
  rowsOf(product, jump => jump.kind === 'sensor' ? jump.station !== null : jump.station === null)

/**
 * The jump at each gauge for the change `row` names.
 */
const gaugesOf = (product: string, row: Row): Row[] =>
  rowsOf(product, jump => jump.change === row.change && jump.station !== null)

/**
 * How a row names itself, the change and, where it measures one gauge, the
 * gauge.
 */
const nameOf = (row: Row, gauge = false): string =>
  gauge ? jumps.namedOf(row.station) : row.station === null ? row.change : `${row.change}, ${jumps.namedOf(row.station)}`

/**
 * The steps a scale's grid may take, in centimeters.
 */
const STEPS = [5, 10, 25, 50, 100] as const

/**
 * How far a card's scale reaches either side of zero and the step its grid
 * takes, in centimeters.
 */
interface Scale {
  readonly reach : number
  readonly step  : number
}

/**
 * The scale holding every interval of `rows`, its grid the smallest of
 * `STEPS` drawing at most four lines on each side and its reach rounded up to
 * a whole step.
 */
function scaleOf(rows: readonly Row[]): Scale {
  const far  = jumps.reachOf(rows.flatMap(row => [row.applied, row.leftOut]).filter(jump => jump !== undefined))
  const step = STEPS.find(each => far / each <= 4) ?? STEPS.at(-1)!
  return { reach: Math.ceil(far / step) * step, step }
}

/**
 * The most gauges any change touches in any product, the rows the card of
 * each gauge's jump keeps room for.
 */
const MOST = Math.max(1, ...jumps.PRODUCTS.flatMap(product =>
  headlinesOf(product.key).map(row => gaugesOf(product.key, row).length)))

/**
 * How a jump reads beside its interval.
 */
const said = (jump: jumps.Jump | undefined): string => jump
  ? `${centimeters(jump.jump, { signed: true })} (${centimeters(jump.low, { signed: true })} to ${centimeters(jump.high, { signed: true })})`
  : 'none'

/**
 * The key to the figure's marks for `product`, naming the correction it
 * leaves for last.
 */
const keyed = (product: jumps.Product): VNode => markKey(PARTS.key(), [
  { mark: sketched([<path class={PARTS.northBar()} d={svg.level(10, 2, 18)} />, <circle class={PARTS.north()} cx={10} cy={10} r={4} />]), name: `${product.correction} applied` },
  { mark: sketched([<path class={PARTS.leftOutBar()} d={svg.level(10, 2, 18)} />, <circle class={PARTS.leftOut()} cx={10} cy={10} r={4} />]), name: `${product.correction} left out` }
])

/**
 * How a card lays out at the figure's width, the room the names take beside
 * the rows, or none where each name stands over its row, and each row's
 * pitch.
 */
interface Layout {
  readonly label  : number
  readonly narrow : boolean
  readonly step   : number
  readonly w      : number
}

/**
 * How a row of a card stands, at full strength or faded, and what a press on
 * it does.
 */
type Marking = (row: Row, at: number, rows: readonly Row[]) => { lit: boolean, press: Record<string, unknown> }

/**
 * Marks each change's row, the one a reader presses shown alone.
 */
const changing = (on: Ref<number | null>): Marking => (row, at) =>
  ({ lit: litAt(on, at), press: pressOf(on, at, `${nameOf(row)}, ${said(row.applied)}`) })

/**
 * Marks each gauge's row, the gauge every Findings figure shows held at full
 * strength and the rest faded where it stands among them, a press picking
 * its gauge for every figure.
 */
const gauging: Marking = (row, _, rows) => ({
  lit   : row.station === STATION.value || !rows.some(each => each.station === STATION.value),
  press : pickOf(row.station!, `${nameOf(row, true)}, ${said(row.applied)}`)
})

/**
 * One card of rows, each row's jump with the correction applied and left out
 * as a point on the line of its 95% interval, on `scale` either side of a
 * zero line, each row standing and pressing as `marking` sets, with room
 * kept for `slots` rows.
 */
function rowsCard(layout: Layout, scale: Scale, rows: readonly Row[], slots: number, marking: Marking, gauge: boolean): VNode {
  const { label, narrow, step, w } = layout
  const { reach } = scale
  const top  = narrow ? 34 : 22
  const tall = top + slots * step + 8
  const x    = (value: number): number => svg.lerp(label + 8, w - 16, (value + reach) / (2 * reach))
  const grid = svg.range(-reach, reach, scale.step)
  return (
    <svg aria-label={gauge ? 'The jump at each gauge' : 'The jump each change makes'} class='block h-auto w-full overflow-visible' role='group' viewBox={`0 0 ${w} ${tall + 20}`}>
      {grid.map(tick => (
        <g>
          <path class={tick === 0 ? PARTS.zero() : PARTS.grid()} d={svg.plumb(x(tick), 6, tall)} />
          <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(tick))} y={tall + 16}>{tick}</text>
        </g>
      ))}
      {rows.map((row, at) => {
        const y              = top + at * step
        const { lit, press } = marking(row, at, rows)
        return (
          <g class={[GLIDE, lit ? 'opacity-100' : 'opacity-40', 'cursor-pointer outline-none focus-visible:[&>rect:first-child]:stroke-link']} data-part='row' {...press}>
            <rect class='fill-transparent stroke-2' height={step - 4} rx={4} width={w} x={0} y={y - (step - 4) / 2} />
            <foreignObject height={18} width={narrow ? w : label - 12} x={0} y={narrow ? y - 26 : y - 9}>
              <div class='caps truncate text-ink' title={nameOf(row, gauge)}>{nameOf(row, gauge)}</div>
            </foreignObject>
            {SERIES.flatMap(series => {
              const jump = series.corrected ? row.applied : row.leftOut
              const lift = y + series.lift
              return jump ? [
                <path class={series.bar} d={svg.level(lift, x(jump.low), x(jump.high))} />,
                <circle class={series.point} cx={svg.fmt(x(jump.jump))} cy={svg.fmt(lift)} data-part='jump' r={3.5} />
              ] : []
            })}
          </g>
        )
      })}
    </svg>
  )
}

/**
 * The jump SWOT less the gauge makes across each known change, under a
 * choice of product beside the key: a card of each change, the jump across
 * every gauge for a switch in SWOT's processing and at each gauge for a change
 * to a gauge's sensor, and beneath it a card of the jump at each gauge for
 * the change a reader presses, following the gauge every Findings figure
 * shows and picking it on a press, over every jump's numbers folded shut as
 * a table.
 */
export const ChangeJumps = defineComponent({
  name  : 'ChangeJumps',
  slots : WORDS,

  setup(_, { slots }) {
    const figured = useFigure()
    const chosen  = ref(jumps.PRODUCTS[0]!.key)
    const choice  = new Choice(chosen, jumps.PRODUCTS.map(product => product.key))
    const on      = ref<number | null>(null)
    const product = computed(() => jumps.PRODUCTS.find(each => each.key === chosen.value)!)
    watch(chosen, () => { on.value = null })
    return () => (
      <div>
        {slots.default?.()}
        {jumpsOf(figured, product.value, choice, on)}
      </div>
    )
  }
})

/**
 * The figure at its current width for `product`.
 */
function jumpsOf(figured: Figure, product: jumps.Product, choice: Choice<string>, on: Ref<number | null>): VNode {
  const narrow    = figured.narrow.value
  const layout    = { label: narrow ? 0 : 300, narrow, step: narrow ? 50 : 34, w: figured.width() }
  const headlines = headlinesOf(product.key)
  const picked    = headlines[on.value ?? 0]
  const held      = picked && heldOf(picked)
  const gauges    = picked ? gaugesOf(product.key, picked) : []
  return figureOf(figured, 'jumps', [
    <div class={PARTS.controls()}>
      {choice.pills('Product', option => jumps.PRODUCTS.find(each => each.key === option)!.label)}
      {keyed(product)}
    </div>,
    cardOf(narrow ? 'Each change' : 'The jump at each change', 'cm, after less before', rowsCard(layout, scaleOf(headlines), headlines, headlines.length, changing(on), false),
      footOf(on.value === null ? 'Press a change' : picked!.change, held ? `${held.before} and ${held.after} passes` : '')),
    cardOf(narrow ? 'Each gauge' : `At each gauge, ${picked?.change ?? ''}`, 'cm, after less before', rowsCard(layout, scaleOf(rowsOf(product.key, jump => jump.station !== null)), gauges, MOST, gauging, true),
      footOf(held ? `${held.days}-day windows` : '', held ? `${held.start} to ${held.end}` : ''))
  ], () => table(product.key))
}

/**
 * Every jump of `product` as a table.
 */
const table = (product: string): VNode[] => [
  <table>
    <thead>
      <tr>{['Change', 'Gauge', 'From', 'To', 'Window', 'Passes', 'Applied', 'Left out'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {rowsOf(product, () => true).map(row => {
        const held = heldOf(row)
        return (
          <tr>
            <td>{row.change}</td>
            <td>{jumps.namedOf(row.station)}</td>
            <td>{held.start}</td>
            <td>{held.end}</td>
            <td>{`${held.days} days`}</td>
            <td>{`${held.before} and ${held.after}`}</td>
            <td>{said(row.applied)}</td>
            <td>{said(row.leftOut)}</td>
          </tr>
        )
      })}
    </tbody>
  </table>
]
