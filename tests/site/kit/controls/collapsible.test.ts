// @vitest-environment happy-dom
import { Collapsible }      from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref }           from 'vue'

import { test } from '../../common/harness/mounting.ts'

describe('the collapsible control', () => {
  test('wires aria-expanded and aria-controls between trigger and content', async () => {
    const open  = ref(false)
    const shown = mount({
      setup() {
        const fold = new Collapsible(open)
        return () => h('div', fold.root, [
          h('button', fold.trigger, 'Toggle'),
          h('div', fold.content(), 'Body')
        ])
      }
    }, { attachTo: document.body })
    const button = shown.get('button')
    const panel  = shown.get('[data-collapsible]')
    expect([button.attributes('aria-expanded'), button.attributes('aria-controls'), panel.attributes('hidden')])
      .toStrictEqual(['false', panel.attributes('id'), ''])
    await button.trigger('click')
    expect([open.value, button.attributes('aria-expanded'), panel.attributes('hidden')])
      .toStrictEqual([true, 'true', undefined])
  })
})
