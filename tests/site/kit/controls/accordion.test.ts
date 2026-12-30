// @vitest-environment happy-dom
import { Accordion } from '@tidemark/kit/controls'
import { mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick, ref } from 'vue'

import { test } from '../../common/harness/mounting.ts'

const ITEMS = ['first', 'second', 'third'] as const

function placed(
  initial: readonly string[] = ['first'],
  options: ConstructorParameters<typeof Accordion>[1] & { keepMounted?: boolean } = {}
) {
  const value = ref<readonly string[]>(initial)
  let control!: Accordion
  const shown = mount(
    {
      setup() {
        control = new Accordion(value, options)
        return () =>
          h(
            'div',
            control.root,
            ITEMS.map(key =>
              h('section', control.item(key), [
                h('button', control.trigger(key), key),
                h('div', control.content(key, options.keepMounted), `body-${key}`)
              ])
            )
          )
      }
    },
    { attachTo: document.body }
  )
  return { control, shown, value }
}

describe('the accordion control', () => {
  test('opens one item at a time and collapses it on a second press', async () => {
    const { control, shown, value } = placed()
    const triggers = shown.findAll('button')
    expect([control.value, control.opens('first')]).toStrictEqual([['first'], true])
    expect(triggers.map(each => each.attributes('aria-expanded'))).toStrictEqual(['true', 'false', 'false'])
    await triggers[1]!.trigger('click')
    expect([value.value, triggers.map(each => each.attributes('aria-expanded'))]).toStrictEqual([
      ['second'],
      ['false', 'true', 'false']
    ])
    await triggers[1]!.trigger('click')
    expect(value.value).toStrictEqual([])
  })

  test('supports multiple open items, programmatic toggle, keepMounted content, and focus', async () => {
    const { control, shown, value } = placed(['first'], { keepMounted: true, multiple: true })
    expect(shown.findAll('[role="region"]')[1]!.attributes('hidden')).toBeUndefined()
    control.toggle('third')
    expect(value.value).toStrictEqual(['first', 'third'])
    control.toggle('first')
    expect(value.value).toStrictEqual(['third'])
    control.focus('second')
    await nextTick()
    expect(document.activeElement).toBe(shown.findAll('button')[1]!.element)
  })
})

describe('the accordion keyboard and non-collapsible modes', () => {
  test('keeps an open item open when collapsible is false and switches single-mode items via toggle', () => {
    const { control, value } = placed(['first'], { collapsible: false })
    control.toggle('first')
    expect(value.value).toStrictEqual(['first'])
    control.toggle('second')
    expect(value.value).toStrictEqual(['second'])
  })

  test('moves focus across triggers with ArrowDown, ArrowUp, Home, and End', async () => {
    const { shown } = placed(['first'], { loopFocus: false })
    const triggers = shown.findAll<HTMLButtonElement>('button')
    triggers[0]!.element.focus()
    await triggers[0]!.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(triggers[0]!.element)
    await triggers[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(triggers[1]!.element)
    await triggers[1]!.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(triggers[2]!.element)
    await triggers[2]!.trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(triggers[0]!.element)
  })

  test('moves focus with modified navigation keys without opening another item', async () => {
    const { shown, value } = placed()
    const triggers = shown.findAll<HTMLButtonElement>('button')
    triggers[0]!.element.focus()
    await triggers[0]!.trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    expect(document.activeElement).toBe(triggers[1]!.element)
    await triggers[1]!.trigger('keydown', { ctrlKey: true, key: 'Home' })
    expect(document.activeElement).toBe(triggers[0]!.element)
    expect(value.value).toStrictEqual(['first'])
  })

  test('wraps horizontal focus, skipping disabled triggers and leaving the open item alone', async () => {
    const { shown, value } = placed(['first'], { orientation: 'horizontal' })
    const triggers = shown.findAll<HTMLButtonElement>('button')
    triggers[1]!.element.disabled = true
    triggers[0]!.element.focus()
    await triggers[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(triggers[0]!.element)
    await triggers[0]!.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(triggers[2]!.element)
    await triggers[2]!.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(triggers[0]!.element)
    expect(value.value).toStrictEqual(['first'])
  })
})
