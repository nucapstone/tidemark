import { WORDS, everyValue, markKey } from '@tidemark/kit/chrome'
import { Choice }                    from '@tidemark/kit/controls'
import * as svg                      from '@tidemark/kit/drawing'
import { type VNode, defineComponent, ref } from 'vue'

import * as spreads from '../../../lib/shared/findings/spreads.ts'
import { LOOK }     from '../../shared/drawn.tsx'
import { PARTS, gridded, sketched } from './parts.tsx'

/**
 * Where a panel's plot sits inside it, in pixels from each edge, and the
 * panel's size.
 */
const FRAME = { bottom: 56, left: 48, right: 12, tall: 250, top: 30, wide: 420 }

/**
 * The parts each series of a panel takes, the correction applied in Toronto
 * and left out in Apricot.
 */
const SERIES = [
  { bar: PARTS.northBar(), corrected: true, point: PARTS.north(), run: PARTS.northRun() },
  { bar: PARTS.offset(), corrected: false, point: PARTS.leftOut(), run: PARTS.offset() }
] as const

/**
 * One condition's panel, the spread of each bin with the correction applied
 * and left out on a log axis of its own, each series a line through its bins
 * with each value set beside its point, over a dotted line at the spread of
 * every good sample pooled, and the axis's titles.
 */
function panel(product: string, condition: spreads.Condition): VNode {
  const bins    = spreads.binsOf(product, condition)
  const pooled  = [spreads.pooledOf(product, true), spreads.pooledOf(product, false)]
  const values  = bins.flatMap(bin => [bin.applied?.mad, bin.leftOut?.mad])
    .concat(pooled.map(spread => spread?.mad))
    .filter((value): value is number => value !== undefined && value > 0)
  const [lo, hi] = [Math.min(...values) / 1.4, Math.max(...values) * 1.6]
  const bottom  = FRAME.tall - FRAME.bottom
  const y       = (value: number): number =>
    svg.lerp(bottom, FRAME.top, (Math.log(value) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)))
  const x       = (index: number): number =>
    svg.lerp(FRAME.left + 14, FRAME.wide - FRAME.right - 14, bins.length < 2 ? 0.5 : index / (bins.length - 1))
  const { title, x: across } = spreads.AXES[condition]
  return (
    <svg aria-label={`The spread of SWOT less the gauge by ${title.toLowerCase()}`} data-part='panel' role='img' viewBox={`0 0 ${FRAME.wide} ${FRAME.tall}`}>
      <text class={PARTS.heading()} x={0} y={14}>{title}</text>
      {gridded(spreads.ticksOf(lo, hi), y, FRAME.left, FRAME.wide - FRAME.right)}
      <text class={LOOK.label()} text-anchor='middle' transform={`rotate(-90 10 ${(FRAME.top + bottom) / 2})`} x={10} y={(FRAME.top + bottom) / 2}>
        spread of SWOT less gauge, cm
      </text>
      {SERIES.flatMap((series, index) => {
        const all    = pooled[index]
        const points = bins.flatMap((bin, at) => {
          const spread = series.corrected ? bin.applied : bin.leftOut
          return spread && spread.mad > 0 ? [[at, spread] as const] : []
        })
        const lines = [
          all ? <path class={PARTS.bias()} d={svg.level(y(all.mad), FRAME.left, FRAME.wide - FRAME.right)} data-part='pooled' /> : null,
          points.length > 1 ? <path class={series.bar} d={svg.trail(points.map(([at, spread]) => [x(at), y(spread.mad)]))} fill='none' /> : null
        ]
        return lines.concat(points.flatMap(([at, spread]) => [
            <circle class={series.point} cx={svg.fmt(x(at))} cy={svg.fmt(y(spread.mad))} data-part='bin' r={3}>
              <title>{`${spreads.binNamed(condition, spread.bin)}: ${spread.mad} cm from ${spread.samples.toLocaleString('en-US')} samples, ${spread.passes} passes, ${spread.gauges} gauges`}</title>
            </circle>,
            <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(at))} y={svg.fmt(y(spread.mad) + (series.corrected ? 14 : -7))}>{String(spread.mad)}</text>
          ]))
      })}
      {bins.map((bin, at) => (
        <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(at))} y={bottom + 16}>{spreads.binNamed(condition, bin.bin)}</text>
      ))}
      <text class={LOOK.label()} text-anchor='middle' x={(FRAME.left + FRAME.wide - FRAME.right) / 2} y={FRAME.tall - 8}>{across}</text>
    </svg>
  )
}

/**
 * The key to the figure's marks for `product`, naming the correction it leaves
 * for last.
 */
const keyed = (product: spreads.Product): VNode => markKey(PARTS.key(), [
  { mark: sketched([<circle class={PARTS.north()} cx={10} cy={10} r={4} />]), name: `${product.correction} applied` },
  { mark: sketched([<circle class={PARTS.leftOut()} cx={10} cy={10} r={4} />]), name: `${product.correction} left out` },
  { mark: sketched([<path class={PARTS.bias()} d={svg.level(10, 2, 18)} />]), name: 'Every good sample pooled' }
])

/**
 * Every bin of every condition for `product` as a table.
 */
const table = (product: string): VNode[] => [
  <table>
    <thead>
      <tr>{['Condition', 'Bin', 'Applied', 'Left out', 'Samples', 'Passes', 'Gauges'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {spreads.CONDITIONS.flatMap(condition => spreads.binsOf(product, condition).map(bin => (
        <tr>
          <td>{spreads.AXES[condition].title}</td>
          <td>{spreads.binNamed(condition, bin.bin)}</td>
          <td>{bin.applied ? `${bin.applied.mad} cm` : ''}</td>
          <td>{bin.leftOut ? `${bin.leftOut.mad} cm` : ''}</td>
          <td>{(bin.applied ?? bin.leftOut)?.samples.toLocaleString('en-US') ?? ''}</td>
          <td>{(bin.applied ?? bin.leftOut)?.passes ?? ''}</td>
          <td>{(bin.applied ?? bin.leftOut)?.gauges ?? ''}</td>
        </tr>
      )))}
    </tbody>
  </table>
]

/**
 * The spread of SWOT less the gauge across every gauge, one panel for each
 * condition on a log axis of its own, the product's last correction applied
 * and left out drawn together, under a choice of product beside the key, over
 * every bin's numbers folded shut as a table.
 */
export const SpreadPanels = defineComponent({
  name  : 'SpreadPanels',
  slots : WORDS,

  setup(_, { slots }) {
    const chosen = ref(spreads.PRODUCTS[0]!.key)
    const choice = new Choice(chosen, spreads.PRODUCTS.map(product => product.key))
    return () => {
      const product = spreads.PRODUCTS.find(each => each.key === chosen.value)!
      return (
        <div class='@container'>
          {slots.default?.()}
          <div class={PARTS.base()}>
            <div class={PARTS.controls()}>
              {choice.pills('Product', option => spreads.PRODUCTS.find(each => each.key === option)!.label)}
              {keyed(product)}
            </div>
            <div class={PARTS.panels()}>
              {spreads.CONDITIONS.map(condition => <div class={LOOK.chart()}>{panel(product.key, condition)}</div>)}
            </div>
            {everyValue(() => table(product.key))}
          </div>
        </div>
      )
    }
  }
})
