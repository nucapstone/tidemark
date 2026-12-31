// @vitest-environment happy-dom
import { Combobox } from '@tidemark/kit/controls'
import { mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { computed, h, ref } from 'vue'

import { test } from '../../common/harness/mounting.ts'

const ITEMS = [
  { label: 'Portland', value: 'portland' },
  { label: 'Bath', value: 'bath' },
  { label: 'Machias', value: 'machias' }
] as const

const toggled = (list: readonly string[], value: string): readonly string[] =>
  list.includes(value) ? list.filter(each => each !== value) : [...list, value]

function placed(options: { escape?: boolean; homeEnd?: boolean; items?: readonly (typeof ITEMS)[number][] } = {}) {
  const query = ref('')
  const picked = ref<readonly string[]>([])
  const highlighted = ref<string | null>(null)
  const onInput = vi.fn<(value: string) => void>()
  const onOpen = vi.fn<(open: boolean) => void>()
  const source = ref<readonly (typeof ITEMS)[number][]>(options.items ?? ITEMS)
  let control!: Combobox<(typeof ITEMS)[number]>
  const shown = mount(
    {
      setup() {
        const filtered = computed(() =>
          source.value.filter(item => item.label.toLowerCase().includes(query.value.toLowerCase()))
        )
        control = new Combobox(filtered, {
          escape: options.escape,
          homeEnd: options.homeEnd,
          inputValue: query,
          itemLabel: item => item.label,
          itemValue: item => item.value,
          multiple: true,
          onHighlight: value => {
            highlighted.value = value
          },
          onInput,
          onOpenChange: onOpen,
          onSelect: value => {
            picked.value = toggled(picked.value, value)
          },
          open: true,
          value: picked
        })
        return () =>
          h('div', control.root, [
            h('label', control.label, 'Places'),
            h('input', control.input),
            h(
              'div',
              { ...control.list, 'aria-label': 'Places' },
              filtered.value.map(item => h('button', { ...control.item(item), type: 'button' }, item.label))
            )
          ])
      }
    },
    { attachTo: document.body }
  )
  return { control, highlighted, onInput, onOpen, picked, query, shown, source }
}

describe('the combobox control', () => {
  test('filters items, updates aria-activedescendant on arrow keys, and selects on Enter or click', async () => {
    const { control, highlighted, onInput, picked, shown } = placed()
    const input = shown.get('[role="combobox"]')
    const list = shown.get('[role="listbox"]')
    expect(input.attributes('aria-controls')).toBe(list.attributes('id'))
    await input.setValue('ba')
    expect(onInput).toHaveBeenCalledWith('ba')
    await input.setValue('')
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect([highlighted.value, control.highlighted]).toStrictEqual(['portland', 'portland'])
    expect(input.attributes('aria-activedescendant')).toContain('portland')
    await input.trigger('keydown', { key: 'Enter' })
    expect([picked.value, control.state(ITEMS[0]).selected]).toStrictEqual([['portland'], true])
    await shown.get('[data-value="bath"]').trigger('pointerenter')
    expect(highlighted.value).toBe('bath')
    await shown.get('[data-value="bath"]').trigger('click')
    expect(picked.value).toStrictEqual(['portland', 'bath'])
  })

  test('requests closing a controlled list on Alt+Up', async () => {
    const { shown, onOpen } = placed()
    await shown.get('[role="combobox"]').trigger('keydown', { altKey: true, key: 'ArrowUp' })
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(false)
  })

  test('ignores Home, End, and Escape when disabled and highlights or clears programmatically', async () => {
    const { control, highlighted, shown } = placed({ escape: false, homeEnd: false })
    const input = shown.get('[role="combobox"]')
    await input.trigger('keydown', { key: 'Home' })
    await input.trigger('keydown', { key: 'End' })
    await input.trigger('keydown', { key: 'Escape' })
    expect(highlighted.value).toBeNull()
    control.highlight('bath')
    expect(control.highlighted).toBe('bath')
    control.highlight(null)
    expect(control.highlighted).toBeNull()
    expect(highlighted.value).toBeNull()
    control.focusInput()
    expect(document.activeElement).toBe(input.element)
  })
})

describe('the combobox listbox focus and movement', () => {
  test('moves highlight and focus across options on Home, End, ArrowDown, ArrowUp, and ignores other keys', () => {
    const { control, shown } = placed()
    expect(control.move('Tab')).toBeNull()
    expect(control.move('ArrowDown')).toBe('portland')
    expect(control.move('ArrowDown')).toBe('bath')
    expect(control.move('End')).toBe('machias')
    expect(control.move('ArrowDown')).toBe('machias')
    expect(control.move('ArrowUp')).toBe('bath')
    expect(control.move('Home')).toBe('portland')
    expect(control.move('ArrowUp')).toBe('portland')
    expect(document.activeElement).toBe(shown.get('[data-value="portland"]').element)
    control.highlight(null)
    expect(control.move('ArrowUp')).toBe('machias')
  })

  test('focuses an explicit, selected, or first option and returns false when missing or empty', () => {
    const { control, picked, shown } = placed()
    expect(control.focusOption('bath')).toBe(true)
    expect(document.activeElement).toBe(shown.get('[data-value="bath"]').element)
    picked.value = ['machias']
    expect(control.focusOption()).toBe(true)
    expect(document.activeElement).toBe(shown.get('[data-value="machias"]').element)
    picked.value = []
    expect(control.focusOption()).toBe(true)
    expect(document.activeElement).toBe(shown.get('[data-value="portland"]').element)
    expect(control.focusOption('missing')).toBe(false)

    const empty = placed({ items: [] })
    expect([empty.control.focusOption(), empty.control.move('ArrowDown')]).toStrictEqual([false, null])
  })
})

describe('the combobox defaults and unmounted options', () => {
  test('works without optional callbacks or inputValue and handles unrendered option focus', async () => {
    const open = ref(true)
    let control!: Combobox<(typeof ITEMS)[number]>
    const shown = mount(
      {
        setup() {
          control = new Combobox(ITEMS, {
            itemLabel: item => item.label,
            itemValue: item => item.value,
            open,
            value: []
          })
          return () => h('div', control.root, [h('input', control.input)])
        }
      },
      { attachTo: document.body }
    )

    const input = shown.get('[role="combobox"]')
    await input.setValue('po')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'Enter' })
    await input.trigger('keydown', { key: 'Escape' })
    expect(control.focusOption('portland')).toBe(false)
  })
})
