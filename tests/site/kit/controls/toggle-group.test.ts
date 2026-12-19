// @vitest-environment happy-dom
import { ToggleGroup }      from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick, ref } from 'vue'

import { test } from '../../common/harness/mounting.ts'

const CHIPS = ['north', 'south', 'east'] as const

describe('the toggle-group control', () => {
  test('toggles multiple chips independently and roves focus with arrow keys', async () => {
    const value = ref<readonly string[]>(['north'])
    const shown = mount({
      setup() {
        const toggles = new ToggleGroup(value, { multiple: true })
        return () => h('div', { ...toggles.root, 'aria-label': 'Bands' }, CHIPS.map(chip =>
          h('button', toggles.item(chip), chip)))
      }
    }, { attachTo: document.body })

    const buttons = shown.findAll<HTMLButtonElement>('button')
    expect(shown.get('[role="group"]').attributes('tabindex')).toBeUndefined()
    expect(buttons.map(each => [each.attributes('aria-pressed'), each.attributes('tabindex')]))
      .toStrictEqual([['true', '0'], ['false', '-1'], ['false', '-1']])
    await buttons[1]!.trigger('click')
    expect(value.value).toStrictEqual(['north', 'south'])
    buttons[0]!.element.focus()
    await buttons[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(buttons[1]!.element)
    await buttons[1]!.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(buttons[2]!.element)
  })

  test('supports single deselectable selection', async () => {
    const value = ref<readonly string[]>([])
    const shown = mount({
      setup() {
        const toggles = new ToggleGroup(value, { deselectable: true, multiple: false })
        return () => h('div', toggles.root, CHIPS.map(chip => h('button', toggles.item(chip), chip)))
      }
    }, { attachTo: document.body })

    const buttons = shown.findAll('button')
    await buttons[0]!.trigger('click')
    expect(value.value).toStrictEqual(['north'])
    await buttons[1]!.trigger('click')
    expect(value.value).toStrictEqual(['south'])
    await buttons[1]!.trigger('click')
    expect(value.value).toStrictEqual([])
  })
})

describe('the toggle-group initial tab stop', () => {
  test('recomputes tabindex="0" when items change or the first item is disabled', async () => {
    const value    = ref<readonly string[]>([])
    const items    = ref<readonly string[]>(['270', '313', '548'])
    const disabled = ref<ReadonlySet<string>>(new Set())
    const shown    = mount({
      setup() {
        const toggles = new ToggleGroup(value, { deselectable: true, multiple: false })
        return () => h('div', toggles.root, items.value.map(chip =>
          h('button', toggles.item(chip, disabled.value.has(chip)), chip)))
      }
    }, { attachTo: document.body })

    expect(shown.findAll('button').map(each => each.attributes('tabindex'))).toStrictEqual(['0', '-1', '-1'])
    items.value = ['101', '202', '303']
    await nextTick()
    expect(shown.findAll('button').map(each => each.attributes('tabindex'))).toStrictEqual(['0', '-1', '-1'])
    disabled.value = new Set(['101'])
    await nextTick()
    expect(shown.findAll('button').map(each => each.attributes('tabindex'))).toStrictEqual(['-1', '0', '-1'])
  })
})
