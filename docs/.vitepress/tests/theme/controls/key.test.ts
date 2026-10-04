// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h }   from 'vue'

import { drawn, markKey } from '../../../theme/controls/key.ts'

/**
 * A key in a chart's corner naming two marks, one in the hue of its kind and
 * one in an ink of its own.
 */
const keyed = () => mount(defineComponent({
  setup: () => () => markKey('tm-chart-corner', [
    { hue: 'tr-anchor', mark: drawn('<svg viewBox="0 0 18 18"></svg>'), name: 'Anchor' },
    { ink: 'var(--tr-accent)', mark: h('i', { class: 'tm-dot' }), name: 'an entry' },
    { ink: 'var(--tr-sand)', mark: h('i', { class: 'tm-dot' }), name: 'came from', word: 'var(--tm-cashmere-text)' }
  ])
}))

describe('the key in a chart’s corner', () => {
  it('stands in the corner its chart names, as a list a screen reader announces', () => {
    const key = keyed()
    expect([key.classes(), key.attributes('role'), key.attributes('aria-label')])
      .toStrictEqual([['tm-mark-key', 'tm-chart-corner'], 'list', 'What each mark stands for'])
  })

  it('names each mark it stacks, in the order the chart gives them', () => {
    expect(keyed().findAll('.tm-mark-key-name').map(name => name.text()))
      .toStrictEqual(['Anchor', 'an entry', 'came from'])
  })

  it('gives every row a stop of its own, so a keyboard reaches each name', () => {
    expect(keyed().findAll('.tm-mark-key-row').map(row => row.attributes('tabindex'))).toStrictEqual(['0', '0', '0'])
  })

  it('takes a row’s hue from its kind, or its ink from the chart where the row names no kind', () => {
    const [kind, inked] = keyed().findAll('.tm-mark-key-row')
    expect([kind!.classes('tr-anchor'), kind!.attributes('style'), inked!.attributes('style')])
      .toStrictEqual([true, undefined, '--tm-mark-ink: var(--tr-accent);'])
  })

  it('sets a row’s words in a color of their own where the chart names one beside its ink', () => {
    const [, , worded] = keyed().findAll('.tm-mark-key-row')
    expect(worded!.attributes('style')).toBe('--tm-mark-ink: var(--tr-sand); --tm-mark-word: var(--tm-cashmere-text);')
  })

  it('sets a mark drawn from markup at the size a key sets it', () => {
    expect(keyed().get('.tm-mark-key-mark').html()).toContain('viewBox="0 0 18 18"')
  })
})
