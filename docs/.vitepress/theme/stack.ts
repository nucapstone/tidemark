import { type SlotsType, type VNode, defineComponent, h } from 'vue'

/**
 * Every layer a widget trades between, laid in one cell so the widget stands
 * as tall as its tallest layer whichever one shows, which keeps the page
 * beneath still as the reader moves through them. The layer whose key is
 * `shown` fades in as the last fades out, and every other one is inert, so no
 * reader reaches a word it hides.
 */
export const Stack = defineComponent({
  name  : 'Stack',
  props : { shown: { required: true, type: [Number, String] } },
  slots : Object as SlotsType<{ default: () => VNode[] }>,

  setup(props, { slots }) {
    return () => h('div', { class: 'tm-stack' }, slots.default().map(layer => {
      const now = layer.key === props.shown
      return h('div', { class: ['tm-stack-layer', { 'tm-stack-now': now }], inert: !now }, [layer])
    }))
  }
})
