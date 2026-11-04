import * as meter                         from '@zag-js/meter'
import { tv }                             from 'tailwind-variants/lite'
import { type PropType, defineComponent } from 'vue'

import { fixed }        from '../drawing/svg.ts'
import { useSettled }   from '../motion/motion.ts'
import { leftAt }       from './grip.ts'
import { useConnected } from './machine.ts'

/**
 * The ratios a meter marks, the one asked of a mark and the one asked of
 * text.
 */
interface Thresholds {
  mark : number
  text : number
}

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
 * The meter's parts: its label and figure on one row of fixed height over the
 * sunken track, the fill gliding to its ratio in the color of the threshold it
 * reaches, Celadon's text ramp step at text, its shown ramp step at a mark, and
 * Apricot's text ramp step below, a hairline tick standing across the track
 * at each threshold, and each threshold's figure centered beneath its tick.
 */
const PARTS = tv({
  slots: {
    base  : 'grid gap-4',
    fill  : 'absolute h-full rounded-3 motion-safe:transition-all motion-safe:duration-settle',
    head  : 'flex h-20 items-baseline justify-between',
    ratio : 'tabular-nums',
    scale : 'relative h-16',
    step  : 'absolute -translate-x-1/2',
    tick  : 'absolute -inset-y-3 -translate-x-1/2 border-x-0.75 border-quiet',
    track : 'relative h-6 rounded-3 bg-sunken'
  },

  variants: {
    reaches: {
      mark : { fill: 'bg-celadon-shown' },
      none : { fill: 'bg-apricot-text' },
      text : { fill: 'bg-celadon-text' }
    }
  }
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
const along = (ratio: number): string => leftAt(Math.log(ratio) / Math.log(WIDEST))

/**
 * The kind of role whose contrast `ratio` reaches under `thresholds`, text
 * before a mark, or neither.
 */
function reaches(ratio: number, thresholds: Thresholds): 'mark' | 'none' | 'text' {
  if (ratio >= thresholds.text) return 'text'
  return ratio >= thresholds.mark ? 'mark' : 'none'
}

/**
 * A ratio as a meter writes it, as in `4.49:1`.
 */
export const written = (ratio: number): string => `${FIGURE.format(ratio)}:1`

/**
 * The contrast one color keeps against a ground on Zag.js's `meter` machine,
 * read out to a screen reader as its ratio, as a filled track marked at the
 * `thresholds` a widget asks of a mark and of text, the fill taking the color
 * of the threshold it reaches. A changed ratio glides to its new place and
 * its figure counts to it, or lands at once for a reader who prefers reduced
 * motion.
 *
 * Args:
 *   label      : What the meter measures, which names it.
 *   ratio      : The contrast it reads.
 *   thresholds : The ratios it marks.
 */
export const Meter = defineComponent({
  name: 'Meter',

  props: {
    label      : { required: true, type: String },
    ratio      : { required: true, type: Number },
    thresholds : { required: true, type: Object as PropType<Thresholds> }
  },

  setup(props) {
    const shown = useSettled(() => props.ratio)
    const api   = useConnected(meter.machine, meter.connect, () => ({
      max          : WIDEST,
      min          : 1,
      translations : { value: () => written(props.ratio) },
      value        : Number(fixed(props.ratio, 2))
    }))
    return () => {
      const parts = PARTS({ reaches: reaches(props.ratio, props.thresholds) })
      const ticks = Object.entries(props.thresholds)
      return (
        <div {...api.value.getRootProps()} class={parts.base()}>
          <span class={parts.head()}>
            <span {...api.value.getLabelProps()} class='tm-caps'>{props.label}</span>
            <code {...api.value.getValueTextProps()} class={parts.ratio()}>{written(shown.value)}</code>
          </span>
          <span {...api.value.getTrackProps()} class={parts.track()}>
            <span
              {...api.value.getIndicatorProps()}
              class={parts.fill()}
              style={{ width: along(props.ratio) }}
            />
            {ticks.map(([kind, ratio]) => (
              <i class={parts.tick()} key={kind} style={{ left: along(ratio) }} />
            ))}
          </span>
          <span aria-hidden='true' class={parts.scale()}>
            {ticks.map(([kind, ratio]) => (
              <span class={['tm-caps', parts.step()]} key={kind} style={{ left: along(ratio) }}>
                {String(ratio)}
              </span>
            ))}
          </span>
        </div>
      )
    }
  }
})
