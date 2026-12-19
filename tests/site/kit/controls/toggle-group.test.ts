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

function groupOf(initial: readonly string[], options: ConstructorParameters<typeof ToggleGroup>[1]) {
  const value  = ref<readonly string[]>(initial)
  let control! : ToggleGroup
  const shown  = mount({
    setup() {
      control = new ToggleGroup(value, options)
      return () => h('div', control.root, CHIPS.map(chip => h('button', control.item(chip), chip)))
    }
  }, { attachTo: document.body })
  return { buttons: shown.findAll<HTMLButtonElement>('button'), control, value }
}

describe('the toggle-group navigation modes', () => {
  test('clamps non-looping vertical groups and exposes value, pressed, and setValue', async () => {
    const { buttons, control, value } = groupOf(['north'], { loopFocus: false, orientation: 'vertical' })
    expect([control.value, control.pressed('north')]).toStrictEqual([['north'], true])
    control.setValue(['east'])
    await nextTick()
    expect(value.value).toStrictEqual(['east'])

    buttons[0]!.element.focus()
    await buttons[0]!.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(buttons[0]!.element)
    await buttons[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(buttons[1]!.element)
    await buttons[1]!.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(buttons[1]!.element)
    await buttons[1]!.trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(buttons[0]!.element)
  })

  test('supports both-axes wrapping and horizontal ArrowLeft', async () => {
    const { buttons: cells } = groupOf([], { bothAxes: true })
    cells[0]!.element.focus()
    await cells[0]!.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(cells[2]!.element)
    await cells[2]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(cells[0]!.element)
    await cells[0]!.trigger('keydown', { key: 'a' })
    expect(document.activeElement).toBe(cells[0]!.element)

    const { buttons: row } = groupOf([], { orientation: 'horizontal' })
    row[1]!.element.focus()
    await row[1]!.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(row[0]!.element)
    await row[0]!.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(row[0]!.element)

    const { buttons: staticRow } = groupOf([], { rovingFocus: false })
    staticRow[0]!.element.focus()
    await staticRow[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(staticRow[0]!.element)
  })
})
