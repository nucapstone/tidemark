import { usePreferredReducedMotion, useTransition } from '@vueuse/core'
import { computed, defineComponent, h, useId }      from 'vue'

import { CONTRASTS }        from '../lib/shared/palette.ts'
import { CURVE, DURATIONS } from '../lib/shared/timing.ts'

/**
 * A ratio's figure, cut to hundredths rather than rounded, so a ratio short of
 * a threshold never reads as reaching it.
 */
const FIGURE = new Intl.NumberFormat('en-US', {
  maximumFractionDigits : 2,
  minimumFractionDigits : 2,
  roundingMode          : 'floor'
})
/**
 * The widest contrast WCAG measures, black against white.
 */
export const WIDEST = 21

/**
 * Where `ratio` falls along a meter's track, as a percentage of it, on a
 * logarithmic scale from 1:1 at one end to 21:1 at the other, which is how
 * far apart the thresholds read to the eye.
 */
const along = (ratio: number): string => `${(Math.log(ratio) / Math.log(WIDEST) * 100).toFixed(2)}%`

/**
 * The kind of role whose contrast `ratio` reaches, text before a mark, or
 * neither.
 */
function reaches(ratio: number): 'mark' | 'none' | 'text' {
  if (ratio >= CONTRASTS.text) return 'text'
  return ratio >= CONTRASTS.mark ? 'mark' : 'none'
}

/**
 * A ratio as a meter writes it, as in `4.49:1`.
 */
export const written = (ratio: number): string => `${FIGURE.format(ratio)}:1`

/**
 * The contrast one color keeps against a ground, as a filled track marked at
 * the ratios WCAG asks of a mark and of text, the fill taking the color of the
 * threshold it reaches. A changed ratio glides to its new place and its figure
 * counts to it, or lands at once for a reader who prefers reduced motion.
 */
export const Meter = defineComponent({
  name  : 'Meter',
  props : { label: { required: true, type: String }, ratio: { required: true, type: Number } },

  setup(props) {
    const id     = useId()
    const motion = usePreferredReducedMotion()
    const shown  = useTransition(() => props.ratio, {
      disabled : computed(() => motion.value === 'reduce'),
      duration : DURATIONS.settle,
      easing   : CURVE
    })
    const ticks  = Object.entries(CONTRASTS)
    return () => h('div', {
      'aria-labelledby' : id,
      'aria-valuemax'   : WIDEST,
      'aria-valuemin'   : 1,
      'aria-valuenow'   : props.ratio,
      'aria-valuetext'  : written(props.ratio),
      class             : 'tm-meter',
      'data-reaches'    : reaches(props.ratio),
      role              : 'meter'
    }, [
      h('span', { class: 'tm-meter-head' }, [
        h('span', { class: 'tm-caps', id }, props.label),
        h('code', { class: 'tm-meter-ratio' }, written(shown.value))
      ]),
      h('span', { class: 'tm-meter-track' }, [
        h('span', { class: 'tm-meter-fill', style: { width: along(props.ratio) } }),
        ...ticks.map(([kind, ratio]) =>
          h('i', { class: 'tm-meter-tick', key: kind, style: { left: along(ratio) } }))
      ]),
      h('span', { 'aria-hidden': 'true', class: 'tm-meter-scale' }, ticks.map(([kind, ratio]) =>
        h('span', { class: 'tm-caps', key: kind, style: { left: along(ratio) } }, String(ratio))))
    ])
  }
})
