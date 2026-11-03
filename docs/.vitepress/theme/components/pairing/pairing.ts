import { Choice }                                from '@tidemark/kit/controls'
import * as svg                                  from '@tidemark/kit/drawing'
import { type VNode, defineComponent, h, ref }   from 'vue'

import * as pairing from '../../../lib/shared/pairing/pairing.ts'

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
    h('path', { class: 'tm-pairing-axis', d: svg.level(y, left, width - right) }),
    ...[-90, -60, -30, 0, 30, 60, 90].flatMap(minutes => [
      h('path', { class: 'tm-pairing-axis', d: svg.plumb(pairing.xOf(minutes), y, y + 5) }),
      h('text', { 'class': 'tm-pairing-label', 'text-anchor': 'middle', 'x': pairing.xOf(minutes), 'y': y + 20 },
        minutes === 0 ? 'pass' : `${minutes > 0 ? '+' : ''}${minutes} min`)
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
    h('path', { class: 'tm-pairing-pass', d: svg.plumb(pass, top - 8, bottom + 10) }),
    ...readings.slice(1).map((minutes, index) => h('path', {
      class : minutes - readings[index]! > pairing.WINDOW ? 'tm-pairing-gap' : 'tm-pairing-joined',
      d     : svg.trail([at(readings[index]!), at(minutes)])
    })),
    ...readings.map(minutes => h('circle', { class: 'tm-pairing-reading', cx: at(minutes)[0], cy: at(minutes)[1], r: point })),
    ...bracket.paired
      ? [
        h('path', { class: 'tm-pairing-residual', d: svg.plumb(pass, swot, met) }),
        h('circle', { class: 'tm-pairing-paired', cx: pass, cy: met, r: point + 1 }),
        h('text', { 'class': 'tm-pairing-label', 'text-anchor': 'end', 'x': pass - 10, 'y': (swot + met) / 2 + 4 }, 'residual'),
        h('text', { class: 'tm-pairing-label', x: pass + 10, y: met + 16 }, 'paired level')
      ]
      : [
        h('text', { class: 'tm-pairing-missing', x: pass + 10, y: Math.max(met, y(pairing.levelAt(0))) + 22 }, 'no level, so no residual')
      ],
    h('circle', { class: 'tm-pairing-swot', cx: pass, cy: swot, r: point + 1 }),
    h('text', { class: 'tm-pairing-label', x: pass + 10, y: swot - 8 }, 'SWOT height')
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
    h('rect', { class: 'tm-pairing-window', height: 18, width: limit - from, x: from, y: y - 9 }),
    h('path', { class: bracket.paired ? 'tm-pairing-ruler' : 'tm-pairing-gap', d: svg.level(y, from, to) }),
    h('path', {
      class : 'tm-pairing-ruler',
      d     : svg.ticks(svg.range(bracket.before, bracket.after, 6).map(minutes => pairing.xOf(minutes)), y - 4, 8)
    }),
    h('path', { class: 'tm-pairing-limit', d: svg.plumb(limit, y - 13, y + 13) }),
    h('text', { class: 'tm-pairing-limit-label', x: limit + 6, y: y - 15 }, `${pairing.WINDOW} min limit`),
    h('text', { class: bracket.paired ? 'tm-pairing-said' : 'tm-pairing-missing', x: left, y: y + 34 }, pairing.saidOf(bracket))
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
  return h('svg', {
    'aria-label' : `Made-up gauge readings around a pass, ${pairing.saidOf(bracket)}.`,
    'class'      : 'tm-pairing-plot',
    'role'       : 'img',
    'viewBox'    : `0 0 ${width} ${y + 48}`
  }, [
    h('text', { class: 'tm-pairing-label', x: left, y: 20 }, 'Gauge level, made up'),
    ...axis(),
    ...level(readings, bracket),
    ...ruler(bracket)
  ])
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
    return () => h('div', { class: 'tm-pairing' }, [
      h('div', { 'aria-label': 'Readings around the pass', 'class': 'tm-choice', ...choice.group }, pairing.CASES.map(which =>
        h('label', { class: 'tm-caps tm-choice-option', ...choice.option(which) }, [choice.radio(which), SAID[which]]))),
      h('div', { class: 'tm-plate' }, [plate(chosen.value)])
    ])
  }
})
