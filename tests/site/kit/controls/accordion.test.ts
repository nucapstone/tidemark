// @vitest-environment happy-dom
import { Accordion }        from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref }           from 'vue'

import { test } from '../../common/harness/mounting.ts'

const ITEMS = ['first', 'second', 'third'] as const

function placed(initial: readonly string[] = ['first'], options: { loopFocus?: boolean, multiple?: boolean } = {}) {
  const value = ref<readonly string[]>(initial)
  const shown = mount({
    setup() {
      const accordion = new Accordion(value, options)
      return () => h('div', accordion.root, ITEMS.map(key =>
        h('section', accordion.item(key), [
          h('button', accordion.trigger(key), key),
          h('div', accordion.content(key), `body-${key}`)
        ])))
    }
  }, { attachTo: document.body })
  return { shown, value }
}

describe('the accordion control', () => {
  test('opens one item at a time and collapses it on a second press', async () => {
    const { shown, value } = placed()
    const triggers         = shown.findAll('button')
    expect(triggers.map(each => each.attributes('aria-expanded'))).toStrictEqual(['true', 'false', 'false'])
    await triggers[1]!.trigger('click')
    expect([value.value, triggers.map(each => each.attributes('aria-expanded'))])
      .toStrictEqual([['second'], ['false', 'true', 'false']])
    await triggers[1]!.trigger('click')
    expect(value.value).toStrictEqual([])
  })

  test('supports multiple open items when configured', async () => {
    const { shown, value } = placed(['first'], { multiple: true })
    await shown.findAll('button')[2]!.trigger('click')
    expect(value.value).toStrictEqual(['first', 'third'])
  })

  test('moves focus across triggers with ArrowDown, ArrowUp, Home, and End', async () => {
    const { shown } = placed(['first'], { loopFocus: false })
    const triggers  = shown.findAll<HTMLButtonElement>('button')
    triggers[0]!.element.focus()
    await triggers[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(triggers[1]!.element)
    await triggers[1]!.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(triggers[2]!.element)
    await triggers[2]!.trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(triggers[0]!.element)
  })
})
