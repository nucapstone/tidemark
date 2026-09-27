import { type VNode, defineComponent, h, ref } from 'vue'

import { SWATCH_COLOR, SWATCH_MARK } from '../../lib/markdown/swatch.ts'
import * as palette                  from '../../lib/shared/palette.ts'
import { Picker }                    from '../picker.ts'
import { Stack }                     from '../stack.ts'

/**
 * Every color and every shade the palette holds.
 */
const TOKENS = Object.keys(palette.PALETTE) as palette.PaletteName[]

/**
 * What the palette says of one color or shade, meaning its name and its hex,
 * what a declared color is for, and where the palette sets it.
 */
function said(name: palette.PaletteName): VNode {
  const uses    = palette.USES[name]
  const purpose = (palette.PURPOSES as Readonly<Record<string, string | undefined>>)[name]
  return h('div', { class: 'tm-palette-note', key: name }, [
    h('span', { class: 'tm-palette-said' }, [
      h('strong', {}, palette.NAMES[name]),
      h('code', {
        class : SWATCH_MARK,
        style : { [SWATCH_COLOR]: palette.swatch(name) }
      }, palette.PALETTE[name])
    ]),
    purpose ? h('p', {}, `${purpose}.`) : null,
    h('span', { class: 'tm-palette-uses' }, uses.length > 0
      ? uses.map(use => h('span', { class: 'tm-caps tm-palette-use' }, use))
      : 'No role, mark, or series takes it.')
  ])
}

/**
 * The palette's widget, which sets the colors out in their rows for a reader
 * to pick among, and beneath them says what the picked color or shade is and
 * where the palette sets it, at one height whichever is picked.
 */
export const Palette = defineComponent({
  name: 'Palette',

  setup() {
    const color = ref(palette.GROUPS[0]!.colors[0]!)
    const step  = ref<string>(color.value)
    return () => h('div', { class: 'tm-palette' }, [
      h(Picker, {
        'color'          : color.value,
        'onUpdate:color' : (picked: palette.DeclaredName) => { color.value = picked },
        'onUpdate:step'  : (picked: string) => { step.value = picked },
        'step'           : step.value
      }),
      h(Stack, { shown: step.value }, () => TOKENS.map(said))
    ])
  }
})
