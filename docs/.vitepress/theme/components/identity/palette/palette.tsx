import { everyValue }           from '@tidemark/kit/chrome'
import { defineComponent, ref } from 'vue'

import { WIDGETS }            from '../../../../lib/shared/identity/schemas.ts'
import * as palette           from '../../../../lib/shared/identity/palette.ts'
import { Picker }             from './picker.tsx'
import { ColorCard, colorOf } from './card.tsx'
import { ContrastCurve }      from './curve.tsx'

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
    return () => (
      <div class='@container grid gap-14' data-palette=''>
        <Picker
          color={color.value}
          onUpdate:color={(picked: palette.DeclaredName) => { color.value = picked }}
          onUpdate:step={(picked: palette.PaletteName) => { step.value = picked }}
          step={step.value}
        />
        <ContrastCurve
          color={color.value}
          onUpdate:step={(picked: palette.PaletteName) => { step.value = picked }}
          step={step.value}
        />
        <ColorCard step={step.value} />
        {everyValue(slots.default)}
      </div>
    )
  }
})
