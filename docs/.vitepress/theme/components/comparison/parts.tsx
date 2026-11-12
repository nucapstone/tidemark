import { fmt }        from '@tidemark/kit/drawing'
import { useSettled } from '@tidemark/kit/motion'
import { type PropType, type VNode, defineComponent } from 'vue'

import { centimeters, figure } from '../../../lib/shared/common/lengths.ts'
import { type Step }             from '../../../lib/shared/comparison/gauges.ts'
import { LOOK }                 from '../../shared/drawn.tsx'

/**
 * The paint each step of how far a median departs from zero takes, the class
 * its marks fill with, the one its lines stroke with, and the one its words
 * take: the trace's Toronto within the goal, the sand's Cashmere out to twice
 * it, and the accent's Apricot beyond.
 */
export const STEPS: Readonly<Record<Step, { fill: string, pen: string, text: string }>> = {
  far    : { fill: 'fill-apricot-shown', pen: 'pen-apricot-shown', text: 'text-apricot-text' },
  near   : { fill: 'fill-cashmere-shown', pen: 'pen-cashmere-shown', text: 'text-cashmere-text' },
  within : { fill: 'fill-toronto-shown', pen: 'pen-toronto-shown', text: 'text-deep' }
}

/**
 * A difference in centimeters as the comparison reports one, signed unless
 * `signed` is false.
 */
export const cm = (value: number, signed = true): string => centimeters(value, { signed })

/**
 * A whole number of centimeters as a scale marks it, signed, its unit named
 * once at the scale's end.
 */
export const tick = (value: number): string => figure(value, { places: 0, signed: true })

/**
 * A number that counts over to each new value along the site's glide, alone in
 * its own component so only its own words change while it counts, written by
 * `said`.
 */
export const Counted = defineComponent({
  name  : 'Counted',
  props : {
    class : { default: '', type: [String, Array] as PropType<string | readonly string[]> },
    said  : { required: true, type: Function as PropType<(value: number) => string> },
    value : { required: true, type: Number }
  },
  setup(props) {
    const shown = useSettled(() => props.value)
    return () => <span class={['inline-block whitespace-nowrap tabular-nums', props.class]}>{props.said(shown.value)}</span>
  }
})

/**
 * The same count set as an SVG text.
 */
export const CountedText = defineComponent({
  name  : 'CountedText',
  props : {
    said  : { required: true, type: Function as PropType<(value: number) => string> },
    value : { required: true, type: Number }
  },
  setup(props) {
    const shown = useSettled(() => props.value)
    return () => <text>{props.said(shown.value)}</text>
  }
})

/**
 * A mark that glides by its transform, fades, and eases its fill into the hue
 * of a new step, still where a reader prefers reduced motion.
 */
export const GLIDE = 'motion-safe:transition-[transform,opacity,fill,stroke] duration-settle ease-glide'

/**
 * A place and size a mark glides to by its transform.
 */
export const placed = (x: number, y: number, k = 1): Record<string, string> =>
  ({ transform: `translate(${fmt(x)}px, ${fmt(y)}px) scale(${fmt(k)})` })

/**
 * One card of the comparison: its name in small capitals and its statement in
 * small capitals of the ink on the same baseline, over its drawing, with a
 * fixed foot where one is given, raised or sunken.
 */
export const partOf = (name: string, value: VNode | string | null, body: VNode, foot: VNode | null = null, sunken = false): VNode => (
  <section class={[sunken ? 'overflow-hidden rounded-8 border border-rule bg-sunken' : LOOK.chart(), 'grid min-w-0 grid-cols-1 content-start gap-12 px-14 pt-12 pb-14']}>
    <div class='flex min-h-20 min-w-0 items-baseline justify-between gap-12'>
      <p class='m-0 truncate caps text-quiet'>{name}</p>
      {value && <span class='shrink-0 caps text-ink tabular-nums'>{value}</span>}
    </div>
    {body}
    {foot}
  </section>
)
