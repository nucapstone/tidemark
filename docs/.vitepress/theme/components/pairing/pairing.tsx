import { Choice }                           from '@tidemark/kit/controls'
import * as svg                             from '@tidemark/kit/drawing'
import { type VNode, defineComponent, ref } from 'vue'

import * as pairing                   from '../../../lib/shared/pairing/pairing.ts'
import { LOOK, useColumn, useLayout } from '../../shared/drawn.tsx'
import { PARTS }                      from './parts.ts'

/**
 * How each case reads on the choice above the drawing.
 */
const SAID: Readonly<Record<pairing.Case, string>> = {
  limit   : `${pairing.WINDOW} min apart`,
  outage  : 'Outage',
  regular : `Every ${pairing.CADENCE} min`
}

/**
 * The pixels between the lines of the sentence beneath the ruler.
 */
const LINE = 16

/**
 * The time axis beneath the level, ticked at the minutes the layout names
 * either side of the pass.
 */
function axis(tuning: pairing.Tuning): VNode[] {
  const { bottom, left, right, ticks, width } = tuning
  const y = bottom + 10
  return [
    <path class={PARTS.axis()} d={svg.level(y, left, width - right)} />,
    ...ticks.flatMap(minutes => [
      <path class={PARTS.axis()} d={svg.plumb(pairing.xOf(minutes, tuning), y, y + 5)} />,
      <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(pairing.xOf(minutes, tuning))} y={y + 20}>
        {minutes === 0 ? 'pass' : `${minutes > 0 ? '+' : ''}${minutes} min`}
      </text>
    ])
  ]
}

/**
 * The gauge's level joined reading to reading, a stretch longer than the
 * window dashed, beneath SWOT's height at the pass and, where the pass pairs,
 * the level it pairs with and the residual between the two.
 */
function level(readings: readonly number[], bracket: pairing.Bracket, tuning: pairing.Tuning): VNode[] {
  const { above, bottom, point, top } = tuning
  const y    = pairing.yOf(tuning)
  const at   = (minutes: number): svg.Point => [pairing.xOf(minutes, tuning), y(pairing.levelAt(minutes))]
  const pass = pairing.xOf(0, tuning)
  const swot = y(pairing.levelAt(0) + above)
  const met  = y(pairing.pairedOf(bracket))
  return [
    <path class={PARTS.pass()} d={svg.plumb(pass, top - 8, bottom + 10)} />,
    ...readings.slice(1).map((minutes, index) => {
      const gap = minutes - readings[index]! > pairing.WINDOW
      return <path class={gap ? PARTS.gap() : PARTS.joined()} d={svg.trail([at(readings[index]!), at(minutes)])} data-part={gap ? 'gap' : 'joined'} />
    }),
    ...readings.map(minutes =>
      <circle class={PARTS.reading()} cx={svg.fmt(at(minutes)[0])} cy={svg.fmt(at(minutes)[1])} data-part='reading' r={point} />),
    ...bracket.paired
      ? [
        <path class={PARTS.residual()} d={svg.plumb(pass, swot, met)} data-part='residual' stroke-linecap='round' />,
        <circle class={PARTS.paired()} cx={svg.fmt(pass)} cy={svg.fmt(met)} r={point + 1} />,
        <text class={LOOK.label()} text-anchor='end' x={svg.fmt(pass - 10)} y={svg.fmt((swot + met) / 2 + 4)}>residual</text>,
        <text class={LOOK.label()} x={svg.fmt(pass + 10)} y={svg.fmt(met + 16)}>paired level</text>
      ]
      : [
        <text class={PARTS.missing()} data-part='missing' x={svg.fmt(pass + 10)} y={svg.fmt(Math.max(met, y(pairing.levelAt(0))) + 22)}>
          no level, so no residual
        </text>
      ],
    <circle class={PARTS.swot()} cx={svg.fmt(pass)} cy={svg.fmt(swot)} r={point + 1} />,
    <text class={LOOK.label()} x={svg.fmt(pass + 10)} y={svg.fmt(swot - 8)}>SWOT height</text>
  ]
}

/**
 * The ruler beneath the level, the gap between the readings either side of
 * the pass graduated at the gauge's cadence, over the window's band and its
 * limit, above the sentence on the gap on the lines the layout sets it on.
 */
function ruler(bracket: pairing.Bracket, tuning: pairing.Tuning): VNode[] {
  const { left, right, ruler: y, width } = tuning
  const [from, to] = [pairing.xOf(bracket.before, tuning), pairing.xOf(bracket.after, tuning)]
  const limit      = Math.min(pairing.xOf(bracket.before + pairing.WINDOW, tuning), width - right)
  return [
    <rect class={PARTS.window()} height={18} width={svg.fmt(limit - from)} x={svg.fmt(from)} y={y - 9} />,
    <path class={bracket.paired ? PARTS.ruler() : PARTS.gap()} d={svg.level(y, from, to)} data-part={bracket.paired ? 'ruler' : 'gap'} />,
    <path class={PARTS.ruler()} d={svg.ticks(svg.range(bracket.before, bracket.after, pairing.CADENCE).map(minutes => pairing.xOf(minutes, tuning)), y - 4, 8)} />,
    <path class={PARTS.limit()} d={svg.plumb(limit, y - 13, y + 13)} />,
    <text class={PARTS.limitLabel()} data-part='limit' x={svg.fmt(limit + 6)} y={y - 15}>{`${pairing.WINDOW} min limit`}</text>,
    <text class={bracket.paired ? PARTS.said() : PARTS.missing()} data-part={bracket.paired ? 'said' : 'missing'} x={left} y={y + 34}>
      {pairing.linesOf(bracket, tuning).map((line, at) => <tspan dy={at ? LINE : 0} x={left}>{line}</tspan>)}
    </text>
  ]
}

/**
 * The drawing for one case at the layout `tuning` sets out, the level and the
 * ruler beneath it, marked as made up.
 */
function plate(which: pairing.Case, tuning: pairing.Tuning): VNode {
  const readings = pairing.readingsOf(which)
  const bracket  = pairing.bracketOf(readings)
  const { left, ruler: y, width } = tuning
  return (
    <svg
      aria-label={`Made-up gauge readings around a pass, ${pairing.saidOf(bracket)}.`}
      role='img'
      viewBox={`0 0 ${width} ${y + 48 + LINE * (pairing.linesOf(bracket, tuning).length - 1)}`}
    >
      <text class={LOOK.label()} x={left} y={20}>Gauge level, made up</text>
      {axis(tuning)}
      {level(readings, bracket, tuning)}
      {ruler(bracket, tuning)}
    </svg>
  )
}

/**
 * The pairing drawing, a made-up gauge level around one pass under a choice
 * of readings, the level the pass pairs with on the line between the readings
 * either side of it, and a ruler measuring the gap between them against the
 * window, drawn at the column's width and laid out narrower where the column
 * runs narrow.
 */
export const PairingWindow = defineComponent({
  name: 'PairingWindow',

  setup() {
    const column = useColumn()
    const chosen = ref<pairing.Case>(pairing.OPENS)
    const choice = new Choice(chosen, pairing.CASES)
    const tuning = useLayout(pairing.TUNINGS, column.narrow, column.across)
    return () => (
      <div class={PARTS.base()}>
        {choice.pills('Readings around the pass', which => SAID[which])}
        <div class={LOOK.chart()} ref={column.box}>{plate(chosen.value, tuning.value)}</div>
      </div>
    )
  }
})
