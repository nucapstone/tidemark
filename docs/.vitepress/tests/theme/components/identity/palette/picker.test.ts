// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref }           from 'vue'

import * as palette from '../../../../../lib/shared/identity/palette.ts'
import { Picker }   from '../../../../../theme/components/identity/palette/picker.ts'
import { test }     from '../../../../common/harness/mounting.ts'

const COLORS = palette.GROUPS.flatMap(group => group.colors)

/**
 * A picker holding `from`, on the page so the focus can move among its
 * colors, beside the color and the shade it writes back.
 */
function picking(from: palette.DeclaredName = COLORS[0]!) {
  const color  = ref<string>(from)
  const step   = ref<string>(from)
  const picker = mount({
    render: () => h(Picker, {
      'color'          : color.value,
      'onUpdate:color' : (picked: string) => { color.value = picked },
      'onUpdate:step'  : (picked: string) => { step.value = picked },
      'step'           : step.value
    })
  }, { attachTo: document.body })
  return { color, picker, step }
}

describe('the palette picker', () => {
  test('sets the colors out in the rows the palette declares, each under its caption', () => {
    const { picker } = picking()
    expect(picker.findAll('.tm-picker-label').map(label => label.text()))
      .toStrictEqual(palette.GROUPS.map(group => group.label))
    expect(picker.findAll('.tm-picker-color').map(color => color.attributes('aria-label')))
      .toStrictEqual(COLORS.map(name => palette.NAMES[name]))
  })

  test('describes each color by the caption of its row, and names the group the palette', () => {
    const { picker } = picking()
    const first      = picker.find('.tm-picker-color')
    expect(picker.find(`#${first.attributes('aria-describedby')!}`).text()).toBe(palette.GROUPS[0]!.label)
    expect(picker.find('[role=radiogroup]').attributes('aria-label')).toBe('Palette')
  })

  test('opens the row holding the picked color and widens its band, leaving the rest inert', () => {
    const { picker } = picking('eureka')
    expect(picker.findAll('.tm-picker-open .tm-picker-label').map(label => label.text()))
      .toStrictEqual(['State hues'])
    expect(picker.find('.tm-picker-picked .tm-picker-color').attributes('aria-label')).toBe('Eureka')
    expect(picker.findAll('.tm-picker-words:not([inert])')).toHaveLength(1)
  })

  test.each([
    { from: 'heath',     key: 'ArrowRight', to: 'apricot' },
    { from: 'apricot',   key: 'ArrowLeft',  to: 'heath' },
    { from: 'eureka',    key: 'Home',       to: COLORS[0]! },
    { from: 'toronto',   key: 'End',        to: COLORS.at(-1)! }
  ] as const)('walks from $from to $to on $key, across the rows', async ({ from, key, to }) => {
    const { color, picker, step } = picking(from)
    await picker.find('.tm-picker-color[aria-checked=true]').trigger('keydown', { key })
    expect([color.value, step.value]).toStrictEqual([to, to])
  })

})

describe('the shades the palette picker offers', () => {
  test('offers the picked color’s shades from darkest to lightest, and takes the one clicked', async () => {
    const { picker, step } = picking('toronto')
    const shades           = picker.findAll('.tm-picker-picked .tm-picker-shade')
    expect(shades.map(shade => shade.attributes('aria-label')))
      .toStrictEqual(palette.LADDERS.toronto.map(token => palette.NAMES[token]))
    await shades[0]!.trigger('click')
    expect(step.value).toBe(palette.LADDERS.toronto[0])
  })

  test('takes the shade back to the color itself once another color is picked', async () => {
    const { picker, step } = picking('toronto')
    await picker.findAll('.tm-picker-picked .tm-picker-shade')[0]!.trigger('click')
    await picker.findAll('.tm-picker-color')[1]!.trigger('click')
    expect(step.value).toBe(COLORS[1])
  })

  test('sets no shades on a color the palette mixes none of', () => {
    const { picker } = picking('chambray')
    expect(picker.findAll('.tm-picker-picked .tm-picker-shade')).toHaveLength(0)
  })
})
