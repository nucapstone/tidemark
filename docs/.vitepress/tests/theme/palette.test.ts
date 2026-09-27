// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import * as palette    from '../../lib/shared/palette.ts'
import { Palette }     from '../../theme/components/palette.ts'
import { test }        from '../common/mounting.ts'

/**
 * The words of the one note the widget shows, the rest being inert.
 */
const shownNote = (widget: ReturnType<typeof mount>): string =>
  widget.find('.tm-stack-layer:not([inert])').text()

describe('the palette widget', () => {
  test('opens on the first series hue, saying what it is for and where the palette sets it', () => {
    const widget = mount(Palette)
    const first  = palette.GROUPS[0]!.colors[0]!
    expect(shownNote(widget)).toContain(palette.PURPOSES[first])
    for (const use of palette.USES[first]) expect(shownNote(widget)).toContain(use)
  })

  test('says what a picked shade is and where the palette sets it', async () => {
    const widget = mount(Palette, { attachTo: document.body })
    await widget.find('.tm-picker-picked .tm-picker-shade').trigger('click')
    await nextTick()
    const shade = palette.LADDERS.toronto[0]!
    expect(shownNote(widget)).toContain(palette.NAMES[shade])
    expect(shownNote(widget)).toContain(palette.PALETTE[shade])
  })

  test('says so where no role, mark, or series takes a color', async () => {
    const widget = mount(Palette, { attachTo: document.body })
    await widget.findAll('.tm-picker-color').find(color => color.attributes('aria-label') === 'Heath')!.trigger('click')
    expect(shownNote(widget)).toContain('No role, mark, or series takes it.')
  })

  test('keeps every note in one stack, so the page beneath stands still', () => {
    const widget = mount(Palette)
    expect(widget.findAll('.tm-stack-layer')).toHaveLength(Object.keys(palette.PALETTE).length)
  })
})
