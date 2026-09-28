import { type Ref, type VNode, computed, defineComponent, h, mergeProps, useId } from 'vue'

import * as palette from '../lib/shared/palette.ts'
import { Choice }   from './choice.ts'

/**
 * What a picker holds while a reader picks, meaning the color picked, the one
 * radio group of every color, and the one of the picked color's shades.
 */
interface Picking {
  color  : Ref<palette.DeclaredName>
  colors : Choice<palette.DeclaredName>
  shades : Choice<palette.PaletteName>
}

/**
 * Every declared color, in the order the palette's rows set them out.
 */
const COLORS = palette.GROUPS.flatMap(group => group.colors)

/**
 * One color's band, the radio that picks it laid across the whole band, and
 * the words and shades the band shows once it is picked, which stay inert
 * while it is not.
 */
function band(name: palette.DeclaredName, caption: string, { color, colors, shades }: Picking): VNode {
  return h('div', {
    class : ['tm-picker-band', { 'tm-picker-picked': name === color.value }],
    style : painted(name)
  }, [
    h('button', mergeProps(colors.option(name), {
      'aria-describedby' : caption,
      'aria-label'       : palette.NAMES[name],
      class              : 'tm-picker-color',
      type               : 'button'
    })),
    h('div', { class: 'tm-picker-words', inert: name !== color.value }, [
      h('span', { class: 'tm-caps' }, name),
      h('strong', {}, palette.NAMES[name]),
      h('span', { class: 'tm-picker-hex' }, palette.PALETTE[name]),
      palette.LADDERS[name].length > 1 ? shadesOf(name, shades) : null
    ])
  ])
}

/**
 * A color, or one of its shades, painted on its own band with the words set on
 * it in whichever of body text's two colors reads there.
 */
const painted = (name: palette.PaletteName) => ({
  '--tm-picker-fill' : palette.swatch(name),
  '--tm-picker-ink'  : palette.swatch(palette.INKS[name])
})

/**
 * A color's shades, from the darkest to the lightest, each a radio of the
 * shades' one group, named on its own swatch.
 */
function shadesOf(name: palette.DeclaredName, shades: Choice<palette.PaletteName>): VNode {
  return h('div', mergeProps(shades.group, {
    'aria-label' : `Shades of ${palette.NAMES[name]}`,
    class        : 'tm-picker-shades'
  }),
    palette.LADDERS[name].map(token => h('button', mergeProps(shades.option(token), {
      'aria-label' : palette.NAMES[token],
      class        : 'tm-picker-shade',
      style        : painted(token),
      type         : 'button'
    }), [h('span', {}, palette.STEPS[token as keyof typeof palette.STEPS]?.name ?? 'base')])))
}

/**
 * The palette set out in its rows, one band per color, where a reader picks a
 * color and the row holding it opens to show the color's name, its hex, and
 * its shades, which the reader then picks among. The colors, a group named
 * `label`, and the picked color's shades are each one radio group, so the keys walk every color
 * across the rows and every shade of the one picked. A new color is written
 * back as `update:color`, which takes the shade back to the color itself, and
 * a shade as `update:step`, so a widget binds both with `v-model`.
 */
export const Picker = defineComponent({
  emits : ['update:color', 'update:step'],
  name  : 'Picker',
  props : {
    color : { required: true, type: String },
    label : { default: 'Palette', type: String },
    step  : { required: true, type: String }
  },

  setup(props, { emit }) {
    const id    = useId()
    const color = computed({
      get : () => props.color as palette.DeclaredName,
      set : picked => {
        emit('update:color', picked)
        emit('update:step', picked)
      }
    })
    const step  = computed({
      get : () => props.step as palette.PaletteName,
      set : picked => { emit('update:step', picked) }
    })
    const picking: Picking = {
      color  : color,
      colors : new Choice(color, COLORS),
      shades : new Choice(step, () => palette.LADDERS[color.value])
    }

    return () => h('div', mergeProps(picking.colors.group, {
      'aria-label' : props.label,
      class        : 'tm-picker',
      style        : { '--tm-picker-rows': palette.GROUPS.length }
    }), palette.GROUPS.map((group, row) =>
      h('div', { class: ['tm-picker-row', { 'tm-picker-open': group.colors.includes(color.value) }] }, [
        h('span', { class: 'tm-caps tm-picker-label', id: `${id}-${row}` }, group.label),
        h('div', { class: 'tm-picker-bands' }, group.colors.map(name => band(name, `${id}-${row}`, picking)))
      ])))
  }
})
