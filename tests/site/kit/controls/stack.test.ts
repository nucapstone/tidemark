// @vitest-environment happy-dom
import { Stack }            from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick, ref } from 'vue'
import { renderToString }   from 'vue/server-renderer'

import { test } from '../../common/harness/mounting.ts'

/**
 * A stack of two faces' names, showing the first, which a test cuts or lets fade.
 */
const stackOf = (cut = false) => mount({
  render: () => h(Stack, { cut, shown: 'literata' }, () => ['literata', 'young-serif'].map(face => h('p', { key: face }, face)))
})

describe('a stack', () => {
  test('keeps every layer in one cell, showing the one it names and holding the rest inert', async () => {
    const shown   = ref('literata')
    const stacked = mount({
      render: () => h(Stack, { shown: shown.value }, () => ['literata', 'young-serif'].map(face =>
        h('p', { key: face }, face)))
    })
    const states  = () => stacked.findAll('.tm-stack-layer').map(layer =>
      [layer.text(), layer.classes('tm-stack-now'), layer.attributes('inert') !== undefined])
    await nextTick()
    expect(states()).toStrictEqual([['literata', true, false], ['young-serif', false, true]])
    shown.value = 'young-serif'
    await nextTick()
    expect(states()).toStrictEqual([['literata', false, true], ['young-serif', true, false]])
  })

  test.each([
    { cut: false, fades: ['motion-safe:stack-enter', 'motion-safe:stack-leave'] },
    { cut: true, fades: [] }
  ])('hides a layer it sets aside, fading between them unless it cuts, here $cut', ({ cut, fades }) => {
    const layers = stackOf(cut).findAll('.tm-stack-layer')
    expect([layers.map(layer => layer.classes('invisible')), layers.flatMap(layer => layer.classes()
      .filter(name => name.startsWith('motion-safe:')))]).toStrictEqual([[false, true], fades])
  })

  test('holds no layer inert and sets out every layer where the page runs no script', async () => {
    const written = await renderToString(h(Stack, { shown: 'literata' }, () =>
      ['literata', 'young-serif'].map(face => h('p', { key: face }, face))))
    expect([written.includes('inert'), written.match(/noscript:visible noscript:row-start-auto noscript:opacity-100/gu)?.length])
      .toStrictEqual([false, 2])
  })
})
