// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick, ref } from 'vue'

import { Stack } from '../../../theme/controls/stack.ts'
import { test }  from '../../common/harness/mounting.ts'

describe('a stack', () => {
  test('keeps every layer in one cell, showing the one it names and holding the rest inert', async () => {
    const shown   = ref('literata')
    const stacked = mount({
      render: () => h(Stack, { shown: shown.value }, () => ['literata', 'young-serif'].map(face =>
        h('p', { key: face }, face)))
    })
    const states  = () => stacked.findAll('.tm-stack-layer').map(layer =>
      [layer.text(), layer.classes('tm-stack-now'), layer.attributes('inert') !== undefined])
    expect(states()).toStrictEqual([['literata', true, false], ['young-serif', false, true]])
    shown.value = 'young-serif'
    await nextTick()
    expect(states()).toStrictEqual([['literata', false, true], ['young-serif', true, false]])
  })
})
