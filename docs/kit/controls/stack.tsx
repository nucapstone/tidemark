import { useMounted }                                  from '@vueuse/core'
import { tv }                                          from 'tailwind-variants/lite'
import { type SlotsType, type VNode, defineComponent } from 'vue'

/**
 * The stack's parts: one grid cell every layer stands in, the layer shown
 * fading in a beat after the last fades out and hides, so the old words clear
 * before the new ones settle, unless the stack `cut`s straight from one layer
 * to the next. With script turned off, every layer stands in a row of its own,
 * one beneath the last. The names `tm-stack`, `tm-stack-layer`, and `tm-stack-now`
 * stay on the parts for the sheet of a widget that sets out its layers.
 */
const PARTS = tv({
  slots: {
    base  : 'tm-stack grid',
    layer : [
      'tm-stack-layer col-start-1 row-start-1 min-w-0',
      'noscript:visible noscript:row-start-auto noscript:opacity-100'
    ]
  },

  variants: {
    cut : { false: {} },
    now : { false: { layer: 'invisible opacity-0' }, true: { layer: 'tm-stack-now' } }
  },

  compoundVariants: [
    { class: { layer: 'motion-safe:stack-leave' }, cut: false, now: false },
    { class: { layer: 'motion-safe:stack-enter' }, cut: false, now: true }
  ]
})

/**
 * Every layer a widget trades between, laid in one cell so the widget stands
 * as tall as its tallest layer whichever one shows, which keeps the page
 * beneath still as the reader moves through them. The layer whose key is
 * `shown` fades in as the last fades out, or stands at once where the stack
 * `cut`s, and every other one is hidden and, once the page's script runs,
 * inert, so no reader reaches a word it hides. A page read with script turned
 * off sets out every layer.
 *
 * Args:
 *   cut   : Whether the stack moves straight to the layer shown, for layers
 *     that each fill the same box, between which a fade dips to nothing.
 *   shown : The key of the layer shown.
 */
export const Stack = defineComponent({
  name  : 'Stack',
  slots : Object as SlotsType<{ default: () => VNode[] }>,

  props: {
    cut   : { default: false, type: Boolean },
    shown : { required: true, type: [Number, String] }
  },

  setup(props, { slots }) {
    const mounted = useMounted()
    return () => (
      <div class={PARTS().base()}>
        {slots.default().map(layer => {
          const now = layer.key === props.shown
          return (
            <div class={PARTS({ cut: props.cut, now }).layer()} inert={mounted.value && !now}>{layer}</div>
          )
        })}
      </div>
    )
  }
})
