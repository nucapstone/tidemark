import { defineComponent, h } from 'vue'

/**
 * A button a reader turns on or off, whose own words say what it turns, with
 * a thumb that slides along its track to the side it stands at and carries
 * whatever its `thumb` slot draws. It writes the new state back as
 * `update:on`, so a widget binds it with `v-model:on`.
 */
export const Switch = defineComponent({
  emits : ['update:on'],
  name  : 'Switch',
  props : { on: { required: true, type: Boolean } },

  setup(props, { emit, slots }) {
    return () => h('button', {
      'aria-checked' : props.on,
      class          : 'tm-switch',
      onClick        : () => { emit('update:on', !props.on) },
      role           : 'switch',
      type           : 'button'
    }, [
      slots.default?.(),
      h('span', { 'aria-hidden': 'true', class: 'tm-switch-track' }, [
        h('span', { class: 'tm-switch-thumb' }, slots.thumb?.())
      ])
    ])
  }
})
