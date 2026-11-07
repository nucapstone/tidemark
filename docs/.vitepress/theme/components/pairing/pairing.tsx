import { Choice }                         from '@tidemark/kit/controls'
import * as svg                           from '@tidemark/kit/drawing'
import { type VNode, defineComponent, ref } from 'vue'

import * as pairing from '../../../lib/shared/pairing/pairing.ts'
import { PARTS }    from './parts.ts'

/**
 * How each case reads on the choice above the drawing.
 */
const SAID: Readonly<Record<pairing.Case, string>> = {
  limit   : `${pairing.WINDOW} min apart`,
  outage  : 'Outage',
  regular : 'Every 6 min'
}

/**
 * The time axis beneath the level, its ticks every half hour either side of
 * the pass.
 */
function axis(): VNode[] {
  const { bottom, left, right, width } = pairing.TUNING
  const y = bottom + 10
  return [
    <path class={PARTS.axis()} d={svg.level(y, left, width - right)} />,
    ...[-90, -60, -30, 0, 30, 60, 90].flatMap(minutes => [
      <path class={PARTS.axis()} d={svg.plumb(pairing.xOf(minutes), y, y + 5)} />,
      <text class={PARTS.label()} text-anchor='middle' x={svg.fmt(pairing.xOf(minutes))} y={y + 20}>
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
function level(readings: readonly number[], bracket: pairing.Bracket): VNode[] {
  const { above, bottom, point, top } = pairing.TUNING
  const y    = pairing.yOf()
  const at   = (minutes: number): svg.Point => [pairing.xOf(minutes), y(pairing.levelAt(minutes))]
  const pass = pairing.xOf(0)
  const swot = y(pairing.levelAt(0) + above)
  const met  = y(pairing.pairedOf(bracket))
  return [
    <path class={PARTS.pass()} d={svg.plumb(pass, top - 8, bottom + 10)} />,
    ...readings.slice(1).map((minutes, index) => minutes - readings[index]! > pairing.WINDOW
      ? <path class={PARTS.gap()} d={svg.trail([at(readings[index]!), at(minutes)])} data-part='gap' />
      : <path class={PARTS.joined()} d={svg.trail([at(readings[index]!), at(minutes)])} />),
    ...readings.map(minutes =>
      <circle class={PARTS.reading()} cx={svg.fmt(at(minutes)[0])} cy={svg.fmt(at(minutes)[1])} data-part='reading' r={point} />),
    ...bracket.paired
      ? [
        <path class={PARTS.residual()} d={svg.plumb(pass, swot, met)} data-part='residual' stroke-linecap='round' />,
        <circle class={PARTS.paired()} cx={svg.fmt(pass)} cy={svg.fmt(met)} r={point + 1} />,
        <text class={PARTS.label()} text-anchor='end' x={svg.fmt(pass - 10)} y={svg.fmt((swot + met) / 2 + 4)}>residual</text>,
        <text class={PARTS.label()} x={svg.fmt(pass + 10)} y={svg.fmt(met + 16)}>paired level</text>
      ]
      : [
        <text class={PARTS.missing()} data-part='missing' x={svg.fmt(pass + 10)} y={svg.fmt(Math.max(met, y(pairing.levelAt(0))) + 22)}>
          no level, so no residual
        </text>
      ],
    <circle class={PARTS.swot()} cx={svg.fmt(pass)} cy={svg.fmt(swot)} r={point + 1} />,
    <text class={PARTS.label()} x={svg.fmt(pass + 10)} y={svg.fmt(swot - 8)}>SWOT height</text>
  ]
}

/**
 * The ruler beneath the level, the gap between the readings either side of
 * the pass graduated every 6 minutes, over the window's band and its limit.
 */
function ruler(bracket: pairing.Bracket): VNode[] {
  const { left, right, ruler: y, width } = pairing.TUNING
  const [from, to] = [pairing.xOf(bracket.before), pairing.xOf(bracket.after)]
  const limit      = Math.min(pairing.xOf(bracket.before + pairing.WINDOW), width - right)
  return [
    <rect class={PARTS.window()} height={18} width={svg.fmt(limit - from)} x={svg.fmt(from)} y={y - 9} />,
    bracket.paired
      ? <path class={PARTS.ruler()} d={svg.level(y, from, to)} />
      : <path class={PARTS.gap()} d={svg.level(y, from, to)} data-part='gap' />,
    <path class={PARTS.ruler()} d={svg.ticks(svg.range(bracket.before, bracket.after, 6).map(minutes => pairing.xOf(minutes)), y - 4, 8)} />,
    <path class={PARTS.limit()} d={svg.plumb(limit, y - 13, y + 13)} />,
    <text class={PARTS.limitLabel()} data-part='limit' x={svg.fmt(limit + 6)} y={y - 15}>{`${pairing.WINDOW} min limit`}</text>,
    bracket.paired
      ? <text class={PARTS.said()} data-part='said' x={left} y={y + 34}>{pairing.saidOf(bracket)}</text>
      : <text class={PARTS.missing()} data-part='missing' x={left} y={y + 34}>{pairing.saidOf(bracket)}</text>
  ]
}

/**
 * The drawing for one case, the level and the ruler beneath it, marked as
 * made up.
 */
function plate(which: pairing.Case): VNode {
  const readings = pairing.readingsOf(which)
  const bracket  = pairing.bracketOf(readings)
  const { left, ruler: y, width } = pairing.TUNING
  return (
    <svg aria-label={`Made-up gauge readings around a pass, ${pairing.saidOf(bracket)}.`} role='img' viewBox={`0 0 ${width} ${y + 48}`}>
      <text class={PARTS.label()} x={left} y={20}>Gauge level, made up</text>
      {axis()}
      {level(readings, bracket)}
      {ruler(bracket)}
    </svg>
  )
}

/**
 * The pairing drawing, a made-up gauge level around one pass under a choice
 * of readings, the level the pass pairs with on the line between the readings
 * either side of it, and a ruler measuring the gap between them against the
 * window.
 */
export const PairingWindow = defineComponent({
  name: 'PairingWindow',

  setup() {
    const chosen = ref<pairing.Case>(pairing.OPENS)
    const choice = new Choice(chosen, pairing.CASES)
    return () => (
      <div class={PARTS.base()}>
        <div aria-label='Readings around the pass' class={PARTS.choice()} {...choice.group}>
          {pairing.CASES.map(which =>
            <label class={PARTS.option()} {...choice.option(which)}>
              {choice.radio(which)}
              {SAID[which]}
            </label>)}
        </div>
        <div class={PARTS.plate()}>{plate(chosen.value)}</div>
      </div>
    )
  }
})
