import { markKey } from '@tidemark/kit/chrome'
import * as svg    from '@tidemark/kit/drawing'
import { type Ref, type VNode, defineComponent, onMounted, ref } from 'vue'

import { HOURLY, HOURLY_SIDE, SIDES, type Side } from '../../../lib/shared/neighbors/neighbors.ts'
import { LOOK, sketched }           from '../../shared/drawn.tsx'
import { GLIDE, type Figure, cardOf, figureOf, footOf, litAt, pressOf, useFigure } from '../../shared/cards.tsx'
import { PICKING, STATION, pick }   from '../../shared/picks.ts'
import { cm, correlationOf, paintOf, sidesTable, swatched } from './parts.tsx'

/**
 * The diamond the gauge's level above SWOT takes on each bar.
 */
const DIAMOND = 'M0 -7 L6 0 L0 7 L-6 0 Z'

/**
 * Each side of a gauge publishing its level high, every gauge but the one
 * drawn hour by hour, whose level follows no tide.
 */
const HIGH: readonly Side[] = SIDES.filter(side => side.station !== HOURLY)

/**
 * How a side names itself on its row, the gauge's label and, where its level
 * stepped, which side of the step it covers.
 */
const nameOf = (side: Side): string => side.side === 'whole' ? side.label : `${side.label}, ${side.side}`

/**
 * SWOT's height above the neighbor on a side, the gap plus the median
 * residual, which reads the gauge's own level out.
 */
const swotOf = (side: Side): number => side.gap + (side.median ?? 0)

/**
 * The gauge's level above SWOT at a side, the median residual with its sign
 * turned.
 */
const aboveOf = (side: Side): number => -(side.median ?? 0)

/**
 * The reach of a scale holding every gap and every height of `sides`, rounded
 * up to a whole `step`.
 */
const reachOf = (sides: readonly Side[], step: number): number =>
  Math.ceil(Math.max(...sides.flatMap(side => [side.gap, aboveOf(side)])) / step) * step

/**
 * The key to the figure's marks, each named once a reader reaches for it.
 */
const key = (): VNode => markKey('static flex-row justify-end', [
  { mark: sketched([<rect class='fill-quiet' height={8} rx={2} width={16} x={2} y={6} />]), name: 'Level above the neighbor' },
  { mark: sketched([<path class='fill-apricot-shown' d={DIAMOND} transform='translate(10 10)' />]), name: 'Level above SWOT' }
])

/**
 * A scale of `ticks` across `x` beneath the rows, its hairlines from `top` to
 * `bottom` and its numbers at `y`.
 */
const scaleOf = (x: (value: number) => number, ticks: readonly number[], top: number, bottom: number, y: number): VNode[] => ticks.map(tick => (
  <g>
    <path class='stroke-rule stroke-1' d={svg.plumb(x(tick), top, bottom)} />
    <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(tick))} y={y}>{tick}</text>
  </g>
))

/**
 * How the figure lays out at its current width: the width of each drawing,
 * whether it stacks each name over its bar, the room the names take beside
 * the bars where it does not, and the height of the first row.
 */
interface Layout {
  readonly label  : number
  readonly narrow : boolean
  readonly top    : number
  readonly w      : number
}

/**
 * A row's name, over its bar where the figure lays out narrow and beside it
 * elsewhere, centered on `y`.
 */
const namedOf = ({ label, narrow, w }: Layout, side: Side, y: number): VNode => (
  <foreignObject height={18} width={narrow ? w : label - 12} x={0} y={narrow ? y - 26 : y - 9}>
    <div class='caps text-ink'>{swatched(side.station, nameOf(side))}</div>
  </foreignObject>
)

/**
 * The card of the brook, its level above the harbor's a bar and its level
 * above SWOT a diamond on a scale of its own, over the hourly correlation of
 * the two.
 */
function brookCardOf(layout: Layout): VNode {
  const { label, narrow, top, w } = layout
  const far = reachOf([HOURLY_SIDE], 100)
  const x   = (value: number): number => svg.lerp(label + 8, w - 16, value / far)
  return cardOf(narrow ? 'Level of a brook' : 'Level of a brook, not the tide', 'cm above the neighbor', (
    <svg aria-label={`${HOURLY_SIDE.label} above ${HOURLY_SIDE.neighbor_label} and above SWOT`} class='block h-auto w-full' role='img' viewBox={`0 0 ${w} ${top + 40}`}>
      {scaleOf(x, svg.range(0, far, 100), top - 14, top + 22, top + 36)}
      {namedOf(layout, HOURLY_SIDE, top)}
      <rect class={paintOf(HOURLY_SIDE.station).fill} height={12} rx={2} width={svg.fmt(x(HOURLY_SIDE.gap) - x(0))} x={svg.fmt(x(0))} y={top - 6} />
      <path class='fill-apricot-shown stroke-raised stroke-1.5' d={DIAMOND} transform={`translate(${svg.fmt(x(aboveOf(HOURLY_SIDE)))} ${top})`} />
    </svg>
  ), footOf(narrow ? 'Hourly r, harbor' : `Hourly correlation with ${HOURLY_SIDE.neighbor_label}`, correlationOf(HOURLY_SIDE)))
}

/**
 * The four large target biases grouped by their cause: a card of every gauge
 * that publishes its level high, its mean height above its neighbor a bar and
 * its level above SWOT a diamond on it, Jonesport's two sides of its step
 * apart, a press on a row naming the neighbor and how closely the two agree
 * and picking the row's gauge for every figure, and beneath it a card of the
 * brook, its level hundreds of centimeters above the harbor's.
 */
export const TwoCauses = defineComponent({
  name: 'TwoCauses',
  setup() {
    const figured = useFigure()
    const risen   = ref(false)
    const on      = ref<number | null>(null)
    onMounted(() => { requestAnimationFrame(() => { risen.value = true }) })
    return () => causesOf(figured, risen.value, on)
  }
})

/**
 * The figure at its current width, the bars risen once it has mounted.
 */
function causesOf(figured: Figure, risen: boolean, on: Ref<number | null>): VNode {
  const narrow = figured.narrow.value
  const layout = { label: narrow ? 0 : 268, narrow, top: narrow ? 34 : 24, w: figured.width() }
  const { label, top, w } = layout
  const step   = narrow ? 50 : 36
  const reach  = reachOf(HIGH, 25)
  const x      = (value: number): number => svg.lerp(label + 8, w - 16, value / reach)
  const shown  = on.value === null ? null : HIGH[on.value] ?? null
  const tall   = HIGH.length * step + 22
  const bar = (side: Side, at: number): VNode => (
    <g class={[PICKING, GLIDE, litAt(on, at) ? 'opacity-100' : 'opacity-40']} data-part='row' data-station={side.station} {...pressOf(on, at, `${nameOf(side)}, ${cm(side.gap)} above ${side.neighbor_label}`, event => { pick(STATION, side.station, event) })}>
      <rect class='fill-transparent stroke-2' height={30} rx={4} width={w} x={0} y={-15} />
      <rect class={[paintOf(side.station).fill, GLIDE]} height={12} rx={2} style={{ transform: `scaleX(${risen ? 1 : 0})`, transformOrigin: `${svg.fmt(x(0))}px 0`, transitionDelay: `calc(var(--tm-pause-reach) * ${at})` }} width={svg.fmt(x(side.gap) - x(0))} x={svg.fmt(x(0))} y={-6} />
      <path class={['fill-apricot-shown stroke-raised stroke-1.5', GLIDE, risen ? 'opacity-100' : 'opacity-0']} d={DIAMOND} style={{ transform: `translateX(${svg.fmt(x(aboveOf(side)))}px)`, transitionDelay: `calc(var(--tm-pause-reach) * ${at} + var(--tm-pause-hold))` }} />
    </g>
  )
  return figureOf(figured, 'causes', [
    cardOf(narrow ? 'Published high' : 'Level published high', 'cm above the neighbor', (
      <div class='grid gap-6'>
        {key()}
        <svg aria-label='Each gauge publishing its level high, its height above its neighbor and above SWOT' class='block h-auto w-full overflow-visible' role='group' viewBox={`0 0 ${w} ${tall}`}>
          {scaleOf(x, svg.range(0, reach, 25), 6, tall - 16, tall - 3)}
          {HIGH.map((side, at) => {
            const y = top + at * step
            return (
              <g>
                {namedOf(layout, side, y)}
                <g transform={`translate(0 ${y})`}>{bar(side, at)}</g>
              </g>
            )
          })}
        </svg>
      </div>
    ), footOf(shown === null ? 'Press a gauge' : `${shown.neighbor_label} · ${shown.passes ?? 0} passes`, shown === null ? '' : `${cm(Math.abs(swotOf(shown)), false)} apart`)),
    brookCardOf(layout)
  ], sidesTable)
}
