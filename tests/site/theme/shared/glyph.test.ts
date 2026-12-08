// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent }      from 'vue'

import { ICONED, LIGHTS } from '../../../../docs/.vitepress/lib/shared/gauges/lanes/icons.ts'
import { glyph, iconed }  from '../../../../docs/.vitepress/theme/shared/glyph.tsx'

/**
 * The classes a widget hands an icon and its lights.
 */
const CLASSES = { icon: 'size-13', lights: 'stroke-2.25' }

/**
 * The glyph `glyph` draws from the arguments given, on a page of its own.
 */
const drawn = (...given: Parameters<typeof glyph>) => mount(defineComponent({ setup: () => () => glyph(...given) }))

describe('an icon of the fetch’s lanes drawn inline', () => {
  it('draws the icon’s line in round strokes hidden from a screen reader, under the class the widget names', () => {
    const icon = drawn(ICONED.keep, CLASSES)
    expect([
      icon.classes(),
      icon.attributes('aria-hidden'),
      icon.attributes('stroke-linecap'),
      icon.attributes('stroke-linejoin'),
      icon.findAll('path').map(path => path.attributes('d'))
    ]).toStrictEqual([['size-13'], 'true', 'round', 'round', [ICONED.keep]])
  })

  it('draws a server’s lights beside its line where it carries them, under the class the widget names', () => {
    expect(drawn(ICONED.server, CLASSES, true).get('.stroke-2\\.25').attributes('d')).toBe(LIGHTS)
  })
})

describe('an icon of the fetch’s lanes named by its kind', () => {
  it.each([
    { icon: 'server', lines: 2 },
    { icon: 'keep',   lines: 1 }
  ] as const)('draws the $icon icon in $lines lines, its lights only where it is a server', ({ icon, lines }) => {
    const icons = mount(defineComponent({ setup: () => () => iconed(icon, CLASSES) }))
    expect([icons.find('path').attributes('d'), icons.findAll('path').length]).toStrictEqual([ICONED[icon], lines])
  })
})
