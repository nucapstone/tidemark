// @vitest-environment happy-dom
import { Combobox }         from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { computed, h, ref } from 'vue'

import { test } from '../../common/harness/mounting.ts'

const ITEMS = [
  { label: 'Portland', value: 'portland' },
  { label: 'Bath', value: 'bath' },
  { label: 'Machias', value: 'machias' }
] as const

const toggled = (list: readonly string[], value: string): readonly string[] =>
  list.includes(value) ? list.filter(each => each !== value) : [...list, value]

function placed() {
  const query       = ref('')
  const picked      = ref<readonly string[]>([])
  const highlighted = ref<string | null>(null)
  const shown       = mount({
    setup() {
      const filtered = computed(() => ITEMS.filter(item => item.label.toLowerCase().includes(query.value.toLowerCase())))
      const box      = new Combobox(filtered, {
        inputValue  : query,
        itemLabel   : item => item.label,
        itemValue   : item => item.value,
        multiple    : true,
        onHighlight : value => { highlighted.value = value },
        onSelect    : value => { picked.value = toggled(picked.value, value) },
        open        : true,
        value       : picked
      })
      return () => h('div', box.root, [
        h('input', box.input),
        h('div', { ...box.list, 'aria-label': 'Places' }, filtered.value.map(item =>
          h('button', { ...box.item(item), type: 'button' }, item.label)))
      ])
    }
  }, { attachTo: document.body })
  return { highlighted, picked, shown }
}

describe('the combobox control', () => {
  test('filters items, updates aria-activedescendant on arrow keys, and selects on Enter or click', async () => {
    const { highlighted, picked, shown } = placed()
    const input = shown.get('[role="combobox"]')
    const list  = shown.get('[role="listbox"]')
    expect(input.attributes('aria-controls')).toBe(list.attributes('id'))
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(highlighted.value).toBe('portland')
    expect(input.attributes('aria-activedescendant')).toContain('portland')
    await input.trigger('keydown', { key: 'Enter' })
    expect(picked.value).toStrictEqual(['portland'])
    await shown.get('[data-value="bath"]').trigger('click')
    expect(picked.value).toStrictEqual(['portland', 'bath'])
  })
})
