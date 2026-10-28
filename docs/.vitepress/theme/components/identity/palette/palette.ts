import { defineComponent, h, ref } from 'vue'

import { WIDGETS }            from '../../../../lib/shared/identity/schemas.ts'
import * as palette           from '../../../../lib/shared/identity/palette.ts'
import { Picker }             from './picker.ts'
import { everyValue }         from '../../../controls/values.ts'
import { ColorCard, colorOf } from './card.ts'
import { ContrastCurve }      from './curve.ts'

/**
 * The palette's widget, where a reader picks a color from the palette's rows
 * and then one of its ramp steps, whether among the open row's shades or by its
 * point on the curve beneath, which plots each ramp step's contrast on both
 * schemes' pages. The card under the curve stays in place for every pick, and
 * the region's own tables fold shut beneath it all.
 */
export const Palette = defineComponent({
  name: 'Palette',

  setup(_, { slots }) {
    const step  = ref<palette.PaletteName>(WIDGETS.palette.start)
    const color = ref(colorOf(WIDGETS.palette.start))
    return () => h('div', { class: 'tm-palette' }, [
      h(Picker, {
        'color'          : color.value,
        'onUpdate:color' : (picked: palette.DeclaredName) => { color.value = picked },
        'onUpdate:step'  : (picked: palette.PaletteName) => { step.value = picked },
        'step'           : step.value
      }),
      h(ContrastCurve, {
        'color'         : color.value,
        'onUpdate:step' : (picked: palette.PaletteName) => { step.value = picked },
        'step'          : step.value
      }),
      h(ColorCard, { step: step.value }),
      everyValue(slots.default)
    ])
  }
})
