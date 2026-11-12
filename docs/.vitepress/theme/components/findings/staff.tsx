import * as svg from '@tidemark/kit/drawing'
import { type PropType, type VNode, defineComponent, useId } from 'vue'

import { figure }                   from '../../../lib/shared/common/lengths.ts'
import * as found                   from '../../../lib/shared/findings/traces.ts'
import { MOVE, Swap, at }           from './figure.tsx'
import { BOARD, BOTTOM, type Geometry, RUG, TALL, TOP, geometryOf, swell } from './geometry.ts'
import type { Family }              from './page.ts'
import { PHASE, placed, stretched } from './phases.ts'

/**
 * Rules the board in decimeters between `lo` and `hi`, a mark on every
 * other one and a level written on every meter.
 */
const ruleOf = (lo: number, hi: number, ys: Geometry['ys']): VNode[] =>
  svg.range(lo, hi, 10).map(value => (
    <g>
      {value % 20 === 0
        ? (
          <rect class='fill-ink' height={svg.fmt(Math.max(1, ys(value) - ys(value + 10)) * 0.5)}
            opacity={0.75} width={8} x={BOARD.left + 3} y={svg.fmt(ys(value + 5))} />
        )
        : null}
      <path class='pen-grid stroke-1'
        d={svg.level(ys(value), BOARD.left, value % 100 === 0 ? BOARD.right : BOARD.left + 14)} />
      {value % 100 === 0
        ? (
          <text class='fill-quiet font-numerals text-11' text-anchor='end' x={BOARD.left - 5}
            y={svg.fmt(ys(value) + 4)}>
            {value === 0 ? '0 m' : figure(value / 100, { places: 0, signed: true })}
          </text>
        )
        : null}
    </g>
  ))

/**
 * Draws the staff, its board ruled in decimeters, the water at the gauge's
 * level, a tick for every pass's level, and the window the loupe magnifies,
 * with the two lines reaching from it to the loupe.
 */
function staffOf({ gauge, hi, lo, loupe, one, window, ys }: Geometry, clip: string): VNode[] {
  const across = BOARD.right - BOARD.left
  const reach  = (y: number, to: number): string => stretched(RUG + 9, y, loupe.left - RUG - 9, to - y)
  return [
    <rect class='fill-raised stroke-rule' height={BOTTOM - TOP} rx={2} width={across} x={BOARD.left}
      y={TOP} />,
    ...ruleOf(lo, hi, ys),
    <g clip-path={`url(#${clip}-s)`}>
      <g class={MOVE} style={placed(at(0, ys(gauge)), PHASE.staff)}>
        <rect class='veil-celadon-shown/30' height={BOTTOM - TOP} width={across} x={BOARD.left} y={0} />
      </g>
    </g>,
    <path class={['pen-celadon-shown stroke-2', MOVE]} d={svg.level(0, BOARD.left - 3, BOARD.right + 3)}
      style={placed(at(0, ys(gauge)), PHASE.staff)} />,
    ...one.passes.map(each => (
      <path class='pen-celadon-shown stroke-1' d={`M${RUG},${svg.fmt(ys(each.level))} h7`} opacity={0.55} />
    )),
    <path class={['pen-ink stroke-1', MOVE]} d='M0,0 L1,1' opacity={0.35}
      style={placed(reach(window.top, TOP), PHASE.staff)} vector-effect='non-scaling-stroke' />,
    <path class={['pen-ink stroke-1', MOVE]} d='M0,0 L1,1' opacity={0.35}
      style={placed(reach(window.bottom, BOTTOM), PHASE.staff)} vector-effect='non-scaling-stroke' />,
    <rect
      class={['fill-none stroke-ink stroke-1.5', MOVE]}
      height={1}
      style={placed(
        stretched(BOARD.left - 3, window.top, 1, Math.max(3, window.bottom - window.top)),
        PHASE.staff
      )}
      vector-effect='non-scaling-stroke'
      width={across + 14}
    />
  ]
}

/**
 * Writes a length in centimeters with its sign and without its unit.
 */
const signed = (value: number): string => figure(value, { signed: true })

/**
 * Writes a length in centimeters with its sign and its unit.
 */
const named = (value: number): string => found.centimeters(value, { signed: true })

/**
 * Draws the loupe's window on the two lines: the gauge's water, the rule
 * carried by one transform, SWOT's line and its spread, the usual line, and
 * the bracket with the residual, each label fading on its spot.
 */
function loupeOf(g: Geometry, clip: string): VNode[] {
  const { bracket, clamped, gauge, k, lift, loupe, marks, number, residual, spread, step, swot, up, yl } = g
  const [lens, after] = [PHASE.loupe, PHASE.loupe + 80]
  return [
    <rect class='fill-page stroke-rule' height={BOTTOM - TOP} rx={8} width={loupe.right - loupe.left}
      x={loupe.left} y={TOP} />,
    <g clip-path={`url(#${clip}-l)`}>
      <g class={MOVE} style={placed(at(0, clamped(gauge)), lens)}>
        <rect class='veil-celadon-shown/18' height={BOTTOM - TOP} width={loupe.right - loupe.left}
          x={loupe.left} y={0} />
        <path class='fill-none pen-celadon-shown stroke-2' d={swell(loupe.left, loupe.right, 3)} />
      </g>
      <g class={MOVE} style={placed(stretched(0, lift, 1, k), lens)}>
        {marks.map(value => (
          <path class='pen-grid stroke-1'
            d={svg.level(-value, loupe.right - (value % (step * 2) === 0 ? 10 : 5), loupe.right)}
            vector-effect='non-scaling-stroke' />
        ))}
      </g>
      <g class={MOVE} style={placed(at(0, yl(swot)), lens)}>
        <rect class={['veil-apricot-shown/22', MOVE]} height={2}
          style={placed(`scale(1, ${Math.max(0.75, spread * k).toFixed(3)})`, lens)}
          width={loupe.right - loupe.left} x={loupe.left} y={-1} />
        <path class='pen-apricot-shown stroke-2' d={svg.level(0, loupe.left, loupe.right)} />
      </g>
      <path class={['pen-ink stroke-1 dash-guide', MOVE]} d={svg.level(0, loupe.left, loupe.right)}
        opacity={0.7} style={placed(at(0, clamped(gauge + g.one.usual)), lens)} />
      <path class={['pen-ink stroke-1.5', MOVE]} d='M-5,0 H5' style={placed(at(bracket, yl(swot)), after)} />
      <path class={['pen-ink stroke-1.5', MOVE]} d='M-5,0 H5' style={placed(at(bracket, yl(gauge)), after)} />
      <path class={['pen-ink stroke-1.5', MOVE]} d='M0,0 V1'
        style={placed(stretched(bracket, yl(swot), 1, yl(gauge) - yl(swot)), after)}
        vector-effect='non-scaling-stroke' />
      <g class={MOVE} style={placed(at(bracket + 9, number), after)}>
        <Swap class='fill-ink font-title text-21 tabular-nums edged' delay={lens + 240} svg
          text={signed(residual)} />
      </g>
      <g class={MOVE} style={placed(at(loupe.left + 8, yl(swot) + (up ? -7 : 15)), lens)}>
        <Swap class='caps fill-apricot-text tabular-nums edged' delay={lens + 160} svg
          text={`SWOT ${signed(swot)}`} />
      </g>
      <g class={MOVE} style={placed(at(loupe.left + 8, yl(gauge) + (up ? 17 : -8)), lens)}>
        <Swap class='caps fill-celadon-text tabular-nums edged' delay={lens + 160} svg
          text={`Gauge ${signed(gauge)}`} />
      </g>
    </g>
  ]
}

/**
 * Draws a gauge's staff beside the loupe magnifying where the pass shown
 * stands on it, each mark set by a transform toward that pass so the browser
 * carries it there, the staff's water first, then the loupe's lines, its
 * window, and the bracket between SWOT and the gauge, every number fading to
 * the new pass's on its spot. The loupe's rule is drawn once for the gauge
 * and carried by one transform that scrolls and scales it, so its marks
 * glide with the lines they measure.
 */
export const StaffLoupe = defineComponent({
  name  : 'StaffLoupe',
  props : {
    family : { required: true, type: Object as PropType<Family> },
    width  : { required: true, type: Number }
  },

  setup(props) {
    const clip = `loupe-${useId()}`
    return () => {
      const g = geometryOf(props.family.shown.value, props.family.trace.value, props.width)
      const { gauge, half, hi, lo, loupe, residual, swot } = g
      return (
        <svg
          aria-label={
            `The gauge at ${named(gauge)} and SWOT at ${named(swot)} on NAVD 88, `
          + `${named(residual)} apart`
          }
          class='block h-auto w-full overflow-hidden select-none'
          role='img'
          viewBox={`0 0 ${props.width} ${TALL}`}
        >
          <defs>
            <clipPath id={`${clip}-l`}>
              <rect height={BOTTOM - TOP} rx={8} width={loupe.right - loupe.left} x={loupe.left} y={TOP} />
            </clipPath>
            <clipPath id={`${clip}-s`}>
              <rect height={BOTTOM - TOP} width={BOARD.right - BOARD.left} x={BOARD.left} y={TOP} />
            </clipPath>
          </defs>
          {staffOf(g, clip)}
          {loupeOf(g, clip)}
          <text class='caps fill-quiet' x={BOARD.left - 2} y={TALL - 4}>Tide</text>
          <path class='pen-ink stroke-1 dash-guide' d={`M${loupe.left + 2},${TALL - 8} h18`} opacity={0.7} />
          <Swap class='caps fill-quiet tabular-nums' delay={PHASE.loupe} svg
            text={`Usual ${signed(g.one.usual)}`} x={loupe.left + 26} y={TALL - 4} />
          <Swap anchor='end' class='caps fill-quiet' delay={PHASE.loupe} svg
            text={`×${Math.round((hi - lo) / (2 * half))}`} x={loupe.right} y={TALL - 4} />
        </svg>
      )
    }
  }
})
