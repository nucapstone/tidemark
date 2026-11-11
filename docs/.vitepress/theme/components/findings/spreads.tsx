import { Reach, WORDS, everyValue, markKey } from '@tidemark/kit/chrome'
import { Choice }                           from '@tidemark/kit/controls'
import * as svg                             from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref, watch } from 'vue'

import { centimeters } from '../../../lib/shared/common/lengths.ts'
import * as spreads    from '../../../lib/shared/findings/spreads.ts'
import { LOOK, sketched, useColumn } from '../../shared/drawn.tsx'
import { PARTS, Scrub, gridded, titled } from './parts.tsx'

/**
 * The bin a reader reaches, by its condition and its place among that
 * condition's bins.
 */
interface Reached {
  condition : spreads.Condition
  index     : number
}

/**
 * Every bin a reader has reached, by its condition and its place among that
 * condition's bins.
 */
const HELD = Object.fromEntries(spreads.CONDITIONS.map(condition => [condition, [] as Reached[]])) as Record<spreads.Condition, Reached[]>

/**
 * The one record of the bin at `index` among the bins of `condition`, made
 * the first time a reader reaches it and read back on every reach after.
 */
const reachedOf = (condition: spreads.Condition, index: number): Reached => (HELD[condition][index] ??= { condition, index })

/**
 * Where one condition's panel lays its bins out for `product`, each bin's
 * place across and the height a spread stands at, beside the bins and the
 * pooled spreads with the correction applied and left out, and each bin
 * holding a spread of the series `corrected` names, by its place among the
 * bins, beside that spread and the point it stands at.
 */
interface Laid {
  bins   : spreads.Bin[]
  bottom : number
  hi     : number
  width  : number
  lo     : number
  points : (corrected: boolean) => (readonly [number, spreads.Spread, svg.Point])[]
  pooled : readonly (spreads.Spread | undefined)[]
  x      : (index: number) => number
  y      : (value: number) => number
}

/**
 * Where a panel's plot sits inside it, in pixels from each edge, and the
 * panel's height, each panel as wide as the column.
 */
const FRAME = { bottom: 56, left: 48, right: 12, tall: 250, top: 30 }

/**
 * The parts each series of a panel takes, the correction applied in Celadon
 * and left out in Apricot.
 */
const SERIES = [
  { bar: PARTS.northBar(), corrected: true, point: PARTS.north(), run: PARTS.northRun() },
  { bar: PARTS.leftOutBar(), corrected: false, point: PARTS.leftOut(), run: PARTS.leftOutRun() }
] as const

/**
 * Lays one condition's panel out for `product` on a plate `width` pixels
 * wide, every spread of both series and both pooled spreads reached on a log
 * axis with room either side.
 */
function laidOut(product: string, condition: spreads.Condition, width: number): Laid {
  const bins    = spreads.binsOf(product, condition)
  const pooled  = [spreads.pooledOf(product, true), spreads.pooledOf(product, false)]
  const values  = bins.flatMap(bin => [bin.applied?.mad, bin.leftOut?.mad])
    .concat(pooled.map(spread => spread?.mad))
    .filter((value): value is number => value !== undefined && value > 0)
  const [lo, hi] = [Math.min(...values) / 1.4, Math.max(...values) * 1.6]
  const bottom  = FRAME.tall - FRAME.bottom
  const x       = (index: number): number => svg.lerp(FRAME.left + 14, width - FRAME.right - 14, bins.length < 2 ? 0.5 : index / (bins.length - 1))
  const y       = (value: number): number => svg.lerp(bottom, FRAME.top, (Math.log(value) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)))
  return {
    bins,
    bottom,
    hi,
    lo,
    pooled,
    width,
    x,
    y,
    points : corrected => bins.flatMap((bin, at) => {
      const spread = spreadIn(bin, corrected)
      return spread ? [[at, spread, [x(at), y(spread.mad)]] as const] : []
    })
  }
}

/**
 * The spread of one series in `bin`, the correction applied where the series
 * is `corrected`, or none where the bin rests on too few passes or holds no
 * spread above zero.
 */
const spreadIn = (bin: spreads.Bin, corrected: boolean): spreads.Spread | undefined => {
  const spread = corrected ? bin.applied : bin.leftOut
  return spread && spread.mad > 0 ? spread : undefined
}


/**
 * One condition's panel, the spread of each bin with the correction applied
 * and left out on a log axis of its own, each series a line through its bins
 * with each value set beside its point, over a dotted line at the spread of
 * every good sample pooled, and the axis's titles, the panel's own centered
 * over the plot. The bin a reader reaches in
 * any panel is ringed in its own panel, and a guide at its spread with the
 * correction applied runs across every panel, so a bin in another panel
 * standing at the same spread meets it.
 */
function panel(condition: spreads.Condition, laid: Laid, reached: Reached | null, guide: number | undefined, scrub: Scrub): VNode {
  const { bins, bottom, hi, lo, pooled, width, x, y } = laid
  const { title, x: across } = spreads.AXES[condition]
  const here = reached?.condition === condition ? reached.index : undefined
  return (
    <svg {...scrub.plot} aria-roledescription='panel' data-part='panel' viewBox={`0 0 ${width} ${FRAME.tall}`}>
      {titled(title, FRAME.left, width - FRAME.right)}
      {gridded(spreads.ticksOf(lo, hi), y, FRAME.left, width - FRAME.right)}
      <text class={LOOK.label()} text-anchor='middle' transform={`rotate(-90 13 ${(FRAME.top + bottom) / 2})`} x={13} y={(FRAME.top + bottom) / 2}>
        spread of SWOT - Gauge, cm
      </text>
      {guide !== undefined && guide > lo && guide < hi
        ? <path class={PARTS.guide()} d={svg.level(y(guide), FRAME.left, width - FRAME.right)} data-part='guide' />
        : null}
      {SERIES.flatMap((series, index) => {
        const all    = pooled[index]
        const points = laid.points(series.corrected)
        const lines  = [
          all ? <path class={PARTS.dotted()} d={svg.level(y(all.mad), FRAME.left, width - FRAME.right)} data-part='pooled' /> : null,
          points.length > 1 ? <path class={series.bar} d={svg.trail(points.map(([, , point]) => point))} fill='none' /> : null
        ]
        return lines.concat(points.flatMap(([at, spread, [left, up]]) => [
            <circle class={series.point} cx={svg.fmt(left)} cy={svg.fmt(up)} data-part='bin' r={3} />,
            at === here ? <circle class={PARTS.picked()} cx={svg.fmt(left)} cy={svg.fmt(up)} data-part='reached' r={6} /> : null,
            <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(left)} y={svg.fmt(up + (series.corrected ? 14 : -7))}>{String(spread.mad)}</text>
          ]))
      })}
      {bins.map((bin, at) => (
        <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(at))} y={bottom + 16}>{spreads.binNamed(condition, bin.bin, { bare: true })}</text>
      ))}
      <text class={LOOK.label()} text-anchor='middle' x={(FRAME.left + width - FRAME.right) / 2} y={FRAME.tall - 8}>{across}</text>
    </svg>
  )
}

/**
 * A spread's median absolute deviation as the readout says it.
 */
const madOf = (spread: spreads.Spread | undefined): string => spread ? centimeters(spread.mad) : 'none'

/**
 * What a bin a reader reaches reads out, its condition and bin, its spread
 * with the correction applied and left out, and the samples, passes, and
 * gauges behind it, or how to reach one while a reader reaches none.
 */
function readout(product: spreads.Product, reached: Reached | null): string {
  if (!reached) return 'Point at a panel, or move to one with the Tab key and step with the arrow keys, to read a bin.'
  const bin    = spreads.binsOf(product.key, reached.condition)[reached.index]!
  const spread = bin.applied ?? bin.leftOut
  return `${spreads.AXES[reached.condition].title}, ${spreads.binNamed(reached.condition, bin.bin)}: `
    + `${madOf(bin.applied)} with the ${product.correction} applied, ${madOf(bin.leftOut)} left out, `
    + `from ${spread?.samples.toLocaleString('en-US') ?? 0} samples, ${spread?.passes ?? 0} passes, ${spread?.gauges ?? 0} gauges`
}

/**
 * The key to the figure's marks for `product`, naming the correction it leaves
 * for last.
 */
const keyed = (product: spreads.Product): VNode => markKey(PARTS.key(), [
  { mark: sketched([<circle class={PARTS.north()} cx={10} cy={10} r={4} />]), name: `${product.correction} applied` },
  { mark: sketched([<circle class={PARTS.leftOut()} cx={10} cy={10} r={4} />]), name: `${product.correction} left out` },
  { mark: sketched([<path class={PARTS.dotted()} d={svg.level(10, 2, 18)} />]), name: 'Every good sample pooled' }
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
      {spreads.CONDITIONS.flatMap(condition => spreads.binsOf(product, condition).map(bin => {
        const held = bin.applied ?? bin.leftOut
        return (
          <tr>
            <td>{spreads.AXES[condition].title}</td>
            <td>{spreads.binNamed(condition, bin.bin)}</td>
            <td>{bin.applied ? centimeters(bin.applied.mad) : ''}</td>
            <td>{bin.leftOut ? centimeters(bin.leftOut.mad) : ''}</td>
            <td>{held?.samples.toLocaleString('en-US') ?? ''}</td>
            <td>{held?.passes ?? ''}</td>
            <td>{held?.gauges ?? ''}</td>
          </tr>
        )
      }))}
    </tbody>
  </table>
]

/**
 * The spread of SWOT less the gauge across every gauge, one panel for each
 * condition on a log axis of its own, stacked one above the next, the product's last correction applied
 * and left out drawn together, under a choice of product beside the key, over
 * every bin's numbers folded shut as a table.
 */
export const SpreadPanels = defineComponent({
  name  : 'SpreadPanels',
  slots : WORDS,

  setup(_, { slots }) {
    const column  = useColumn()
    const chosen  = ref(spreads.PRODUCTS[0]!.key)
    const choice  = new Choice(chosen, spreads.PRODUCTS.map(product => product.key))
    const reach   = new Reach<Reached | null>(ref(null))
    const product = computed(() => spreads.PRODUCTS.find(each => each.key === chosen.value)!)
    const laid    = computed(() => Object.fromEntries(spreads.CONDITIONS.map(condition => [condition, laidOut(chosen.value, condition, column.across.value)])) as Record<spreads.Condition, Laid>)
    watch(chosen, () => { reach.picked.value = reach.pointing.value = null })
    const scrubOf = (condition: spreads.Condition): Scrub => new Scrub(
      computed({
        get : () => reach.picked.value?.condition === condition ? reach.picked.value.index : 0,
        set : index => { reach.picked.value = reachedOf(condition, index) }
      }),
      {
        hold      : index => { reach.hold(reachedOf(condition, index)) },
        label     : `The bin of ${spreads.AXES[condition].title.toLowerCase()} the figure reads out, stepped with the arrow keys`,
        marks     : computed(() => SERIES.flatMap(({ corrected }) =>
          laid.value[condition].points(corrected).map(([index, , point]) => [index, point] as const))),
        release   : reach.release,
        valueText : index => readout(product.value, reachedOf(condition, index))
      }
    )
    const scrubs  = Object.fromEntries(spreads.CONDITIONS.map(condition => [condition, scrubOf(condition)])) as Record<spreads.Condition, Scrub>
    return () => {
      const reached = reach.shown.value
      const guide   = reached ? spreadIn(laid.value[reached.condition].bins[reached.index]!, true)?.mad : undefined
      return (
        <div>
          {slots.default?.()}
          <div class={PARTS.base()}>
            <div class={PARTS.controls()}>
              {choice.pills('Product', option => spreads.PRODUCTS.find(each => each.key === option)!.label)}
              {keyed(product.value)}
            </div>
            <p aria-live='polite' class={PARTS.readout()} data-part='readout'>{readout(product.value, reached)}</p>
            <div class={PARTS.panels()}>
              {spreads.CONDITIONS.map((condition, index) => (
                <div class={LOOK.chart()} ref={index === 0 ? column.box : undefined}>{panel(condition, laid.value[condition], reached, guide, scrubs[condition])}</div>
              ))}
            </div>
            {everyValue(() => table(product.value.key))}
          </div>
        </div>
      )
    }
  }
})
