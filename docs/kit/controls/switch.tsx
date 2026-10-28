import * as zagSwitch                       from '@zag-js/switch'
import { tv }                               from 'tailwind-variants/lite'
import { type StyleValue, defineComponent } from 'vue'

import { outOfSight, unlabelled, useConnected } from './machine.ts'

/**
 * The attributes a widget hands a switch, of which a class, a style, and a
 * title land on the switch as a whole.
 */
type Attributes = Record<string, unknown> & { style?: StyleValue, title?: string }

/**
 * The switch's parts: the words saying what it turns, laid among the root's
 * own children, the track, ringed while the keyboard's focus stands on it,
 * and the thumb sliding along it. A switch lays its words in a row beside its
 * track unless it is a `tile`, which the widget's own sheet lays out. A switch
 * not left `bare` sets its own track in the sunken ground, washed in the
 * widget's hue or the link's once it stands on, and its own thumb, sliding to
 * the far end in that hue, whereas a bare one leaves both to the sheet of the
 * page it sits on.
 */
const PARTS = tv({
  slots: {
    base  : 'cursor-pointer',
    thumb : 'absolute motion-safe:transition motion-safe:duration-move',
    words : 'contents',

    control: [
      'relative flex-none',
      'data-focus-visible:focus-ring'
    ]
  },

  variants: {
    bare: {
      false: {
        thumb: 'top-3 left-3 size-10 rounded-5 bg-quiet on:translate-x-12 on:switch-hue',

        control: [
          'h-16 w-28 rounded-8 bg-sunken on:switch-wash',
          'motion-safe:transition-colors motion-safe:duration-move'
        ]
      }
    },

    tile: {
      false: { base: 'inline-flex items-center gap-8' }
    }
  }
})

/**
 * A switch a reader turns on or off on Zag.js's `switch` machine, whose own
 * words say what it turns, with a thumb that slides along its track to the
 * side it stands at and carries whatever its `thumb` slot draws. The page
 * reads it as a switch through a checkbox kept out of sight, which takes the
 * keyboard's focus and Space. It writes the new state back as `update:on`,
 * so a widget binds it with `v-model:on`. A class, a style, and a title land
 * on the switch as a whole, and every other attribute on the checkbox, such
 * as the name a switch with no words of its own reads under.
 *
 * Args:
 *   bare : Whether the page's own sheet sets the track and the thumb.
 *   on   : Whether the switch stands on.
 *   tile : Whether the widget's own sheet lays the switch out as a tile.
 */
export const Switch = defineComponent({
  emits        : ['update:on'],
  inheritAttrs : false,
  name         : 'Switch',

  props: {
    bare : { default: false, type: Boolean },
    on   : { required: true, type: Boolean },
    tile : { default: false, type: Boolean }
  },

  setup(props, { attrs, emit, slots }) {
    const api = useConnected(zagSwitch.machine, zagSwitch.connect, () => ({
      checked         : props.on,
      onCheckedChange : ({ checked }: zagSwitch.CheckedChangeDetails) => { emit('update:on', checked) }
    }))
    return () => {
      const { class: classes, style, title, ...rest } = attrs as Attributes
      const parts                                     = PARTS({ bare: props.bare, tile: props.tile })
      const hidden                                    = outOfSight(api.value.getHiddenInputProps())
      return (
        <label {...api.value.getRootProps()} class={[parts.base(), classes]} style={style} title={title}>
          <input {...(slots.default ? hidden : unlabelled(hidden))} {...rest} role='switch' />
          {slots.default
            ? <span {...api.value.getLabelProps()} class={parts.words()}>{slots.default()}</span>
            : null}
          <span {...api.value.getControlProps()} class={parts.control()}>
            <span {...api.value.getThumbProps()} class={parts.thumb()}>{slots.thumb?.()}</span>
          </span>
        </label>
      )
    }
  }
})
