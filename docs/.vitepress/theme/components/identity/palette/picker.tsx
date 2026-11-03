import { Choice } from '@tidemark/kit/controls'
import { flag }   from '@tidemark/kit/drawing'
import { tv }     from 'tailwind-variants/lite'
import { type Ref, type VNode, computed, defineComponent, mergeProps, useId } from 'vue'

import * as palette from '../../../../lib/shared/identity/palette.ts'

/**
 * What a picker holds while a reader picks, meaning the color picked, the one
 * radio group of every color, the one of the picked color's shades, and the
 * shade picked.
 */
interface Picking {
  color  : Ref<palette.DeclaredName>
  colors : Choice<palette.DeclaredName>
  shades : Choice<palette.PaletteName>
  step   : Ref<palette.PaletteName>
}

/**
 * Every declared color, in the order the palette's rows set them out.
 */
const COLORS = palette.GROUPS.flatMap(group => group.colors)

/**
 * The parts of the picker: the palette set out in its rows, one band per
 * color in the color it is painted in, where the row holding the picked color
 * opens and the picked band widens to show the color's name, its hex, and its
 * shades in whichever of body text's two colors reads there. A band's words
 * fade out before its row closes, and in halfway through the opening of the
 * next, and a narrow picker sets them tighter. A shade widens and lifts under
 * the pointer and once picked, ringed in the ink its words take.
 */
const PARTS = tv({
  slots: {
    bands  : 'flex overflow-hidden rounded-6 ring-1 ring-rule motion-safe:transition-all motion-safe:duration-settle',
    hex    : 'font-numerals text-11.52 tabular-nums',
    label  : 'tm-caps leading-1.3 motion-safe:transition-colors motion-safe:duration-settle',
    named  : 'font-title text-20/1.1 font-400',
    picker : '@container grid content-start gap-6',
    row    : 'grid grid-cols-picker items-start gap-10',
    shades : 'pointer-events-auto mt-8 flex gap-3',

    band: [
      'relative min-w-0 basis-0 overflow-hidden bg-hue motion-safe:transition-all motion-safe:duration-settle'
    ],

    color: [
      'absolute inset-0 cursor-pointer data-focus-visible:outline-2 data-focus-visible:-outline-offset-2',
      'data-focus-visible:outline-link'
    ],

    shade: [
      'grid h-24 min-w-0 basis-0 cursor-pointer place-items-center overflow-hidden rounded-4 border-0 bg-hue p-0',
      'font-numerals text-8.8/1 tracking-0.08 text-hue-ink uppercase hover:grow-17 hover:-translate-y-2 hover:ring-2',
      'hover:ring-hue-ink data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-link',
      'motion-safe:transition-all motion-safe:duration-hover'
    ],

    shown: 'whitespace-nowrap group-hover/shade:opacity-100 motion-safe:transition-opacity motion-safe:duration-hover',

    words: [
      'pointer-events-none absolute inset-0 grid min-w-170 content-end gap-2 p-12 text-hue-ink @max-460:min-w-0',
      'motion-safe:transition-opacity @max-460:p-10'
    ]
  },

  variants: {
    checked: {
      false : { shade: 'grow-5 haloed-hue-ink/30', shown: 'opacity-0' },
      true  : { shade: 'grow-17 -translate-y-2 ring-2 ring-hue-ink', shown: 'opacity-100' }
    },

    open: {
      false : { bands: 'h-30' },
      true  : { bands: 'h-128', label: 'text-link' }
    },

    picked: {
      false : { band: 'grow hover:brightness-108 hover:saturate-105', words: 'opacity-0' },
      true  : { band: 'grow-12', words: 'opacity-100 motion-safe:delay-midway motion-safe:duration-enter' }
    }
  }
})

/**
 * One color's band, the radio that picks it laid across the whole band, and
 * the words and shades the band shows once it is picked, which stay inert
 * while it is not.
 */
function band(name: palette.DeclaredName, caption: string, picking: Picking): VNode {
  const { color, colors } = picking
  const parts = PARTS({ picked: name === color.value })
  return (
    <div class={parts.band()} data-band={name} data-picked={flag(name === color.value)} style={painted(name)}>
      <label {...mergeProps(colors.option(name), { class: parts.color() })} data-color={name}>
        {colors.radio(name, { 'aria-describedby': caption, 'aria-label': palette.NAMES[name] })}
      </label>
      <div class={parts.words()} data-words='' inert={name !== color.value}>
        <span class='tm-caps'>{name}</span>
        <strong class={parts.named()}>{palette.NAMES[name]}</strong>
        <span class={parts.hex()}>{palette.PALETTE[name]}</span>
        {palette.LADDERS[name].length > 1 ? shadesOf(name, picking) : null}
      </div>
    </div>
  )
}

/**
 * A color, or one of its shades, painted on its own band with the words set on
 * it in whichever of body text's two colors reads there.
 */
const painted = (name: palette.PaletteName): Record<string, string> => ({
  '--tm-hue'     : palette.swatch(name),
  '--tm-hue-ink' : palette.swatch(palette.INKS[name])
})

/**
 * A color's shades, from the darkest to the lightest, each a radio of the
 * shades' one group, named on its own swatch.
 */
function shadesOf(name: palette.DeclaredName, { shades, step }: Picking): VNode {
  return (
    <div {...mergeProps(shades.group, { 'aria-label': `Shades of ${palette.NAMES[name]}`, 'class': PARTS().shades() })}>
      {palette.LADDERS[name].map(token => {
        const parts = PARTS({ checked: token === step.value })
        return (
          <label
            {...mergeProps(shades.option(token), { class: ['group/shade', parts.shade()] })}
            data-shade={token}
            style={painted(token)}
          >
            {shades.radio(token, { 'aria-label': palette.NAMES[token] })}
            <span class={parts.shown()}>{palette.RAMP_STEPS[token as keyof typeof palette.RAMP_STEPS]?.name ?? 'base'}</span>
          </label>
        )
      })}
    </div>
  )
}

/**
 * The palette set out in its rows, one band per color, where a reader picks a
 * color and the row holding it opens to show the color's name, its hex, and
 * its shades, which the reader then picks among. The colors and the picked
 * color's shades are each one radio group, so the keys walk every color
 * across the rows and every shade of the one picked. A new color is written
 * back as `update:color`, which takes the shade back to the color itself, and
 * a shade as `update:step`, so a widget binds both with `v-model`.
 */
export const Picker = defineComponent({
  emits : ['update:color', 'update:step'],
  name  : 'Picker',
  props : {
    color : { required: true, type: String },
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
      shades : new Choice(step, () => palette.LADDERS[color.value]),
      step   : step
    }

    return () => (
      <div {...mergeProps(picking.colors.group, { 'aria-label': 'Palette', 'class': PARTS().picker() })} data-picker=''>
        {palette.GROUPS.map((group, row) => {
          const open  = group.colors.includes(color.value)
          const parts = PARTS({ open })
          return (
            <div class={parts.row()} data-open={flag(open)} data-row=''>
              <span class={parts.label()} data-label='' id={`${id}-${row}`}>{group.label}</span>
              <div class={parts.bands()}>{group.colors.map(name => band(name, `${id}-${row}`, picking))}</div>
            </div>
          )
        })}
      </div>
    )
  }
})
