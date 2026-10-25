// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent }      from 'vue'

import { ICONED, LIGHTS } from '../../../../../lib/shared/gauges/lanes/icons.ts'
import { glyph, iconed }  from '../../../../../theme/components/gauges/lanes/glyph.ts'

/**
 * The glyph `glyph` draws from the arguments given, on a page of its own.
 */
const drawn = (...given: Parameters<typeof glyph>) => mount(defineComponent({ setup: () => () => glyph(...given) }))

describe('an icon of the fetch’s lanes drawn inline', () => {
  it('draws the icon’s line hidden from a screen reader, under the lanes’ own class where no widget names one', () => {
    const icon = drawn(ICONED.keep)
    expect([icon.classes(), icon.attributes('aria-hidden'), icon.findAll('path').map(path => path.attributes('d'))])
      .toStrictEqual([['tm-lanes-glyph'], 'true', [ICONED.keep]])
  })

  it('draws a server’s lights beside its line where it carries them, under the class the widget names', () => {
    const icon = drawn(ICONED.server, true, 'tm-catalog')
    expect([icon.classes(), icon.get('.tm-catalog-lights').attributes('d')]).toStrictEqual([['tm-catalog-glyph'], LIGHTS])
  })
})

describe('an icon of the fetch’s lanes named by its kind', () => {
  it.each([
    { icon: 'server', lights: true  },
    { icon: 'keep',   lights: false }
  ] as const)('draws the $icon icon with lights only where it is a server: $lights', ({ icon, lights }) => {
    const icons = mount(defineComponent({ setup: () => () => iconed(icon, 'tm-clone') }))
    expect([icons.find('path').attributes('d'), icons.find('.tm-clone-lights').exists()]).toStrictEqual([ICONED[icon], lights])
  })
})
