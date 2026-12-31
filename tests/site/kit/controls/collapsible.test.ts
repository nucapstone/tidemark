// @vitest-environment happy-dom
import { Collapsible } from '@tidemark/kit/controls'
import { mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick, ref } from 'vue'

import { test } from '../../common/harness/mounting.ts'

describe('the collapsible control', () => {
  test('wires aria-expanded and aria-controls between trigger and content', async () => {
    const open = ref(false)
    let control!: Collapsible
    const shown = mount(
      {
        setup() {
          control = new Collapsible(open)
          return () =>
            h('div', control.root, [
              h('button', control.trigger, 'Toggle'),
              h('div', control.content(), 'Body'),
              h('div', { ...control.content(true), 'data-kept': '' }, 'Kept')
            ])
        }
      },
      { attachTo: document.body }
    )
    const button = shown.get('button')
    const panel = shown.get('[data-collapsible]')
    expect([
      button.attributes('aria-expanded'),
      button.attributes('aria-controls'),
      panel.attributes('hidden'),
      shown.get('[data-kept]').attributes('hidden')
    ]).toStrictEqual(['false', panel.attributes('id'), '', undefined])
    await button.trigger('click')
    expect([open.value, button.attributes('aria-expanded'), panel.attributes('hidden')]).toStrictEqual([
      true,
      'true',
      undefined
    ])
    control.setOpen(false)
    // Zag queues replaceable requests in a microtask before Vue flushes the controlled prop.
    await Promise.resolve()
    await nextTick()
    expect([open.value, control.open, button.attributes('aria-expanded')]).toStrictEqual([false, false, 'false'])
  })
})
