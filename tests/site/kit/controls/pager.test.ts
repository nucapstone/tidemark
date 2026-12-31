// @vitest-environment happy-dom
import { Pager } from '@tidemark/kit/controls'
import { mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref } from 'vue'

import { test } from '../../common/harness/mounting.ts'

const HUES = ['toronto', 'cashmere', 'celadon'] as const

/**
 * A pager over the three hues showing `from`, naming each as `named` does.
 */
function paged(from = 'cashmere', named?: (hue: string) => string) {
  const shown = ref(from)
  const paging = mount({
    render: () =>
      h(Pager, {
        items: HUES,
        label: 'Hues',
        named: named,
        'onUpdate:shown': (hue: string) => {
          shown.value = hue
        },
        shown: shown.value
      })
  })
  return { dots: () => paging.findAll('[data-pagination-item]'), paging, shown }
}

describe('a pager', () => {
  test('names the item shown and its place in the run, in a group the widget names', () => {
    const { paging } = paged()
    expect([
      paging.find('[role=group] .caps').text(),
      paging.get('[role=group]').attributes('aria-label')
    ]).toStrictEqual(['2 of 3 · cashmere', 'Hues'])
  })

  test.each([
    { from: 'cashmere', turn: 'previous-trigger', label: 'Back', to: 'toronto' },
    { from: 'cashmere', turn: 'next-trigger', label: 'Next', to: 'celadon' }
  ])('turns from $from to $to on its $turn', async ({ from, label, to, turn }) => {
    const { paging, shown } = paged(from)
    const trigger = paging.get(`[data-pagination-${turn}]`)
    expect(trigger.attributes('aria-label')).toBe(label)
    await trigger.trigger('click')
    expect(shown.value).toBe(to)
  })

  test.each([
    { from: 'toronto', turn: 'previous-trigger' },
    { from: 'celadon', turn: 'next-trigger' }
  ])('stops its $turn at either end, here at $from', async ({ from, turn }) => {
    const { paging, shown } = paged(from)
    const trigger = paging.get(`[data-pagination-${turn}]`)
    await trigger.trigger('click')
    expect(trigger.attributes('aria-disabled')).toBe('true')
    expect(shown.value).toBe(from)
  })

  test('sets a dot for every item, named as the widget names them, the one shown marked current', () => {
    const { dots } = paged('cashmere', hue => hue.toUpperCase())
    expect(
      dots().map(dot => [dot.attributes('aria-label'), dot.attributes('title'), dot.attributes('aria-current')])
    ).toStrictEqual([
      ['TORONTO', 'TORONTO', undefined],
      ['CASHMERE', 'CASHMERE', 'page'],
      ['CELADON', 'CELADON', undefined]
    ])
  })

  test('takes the dot a reader clicks as the item shown', async () => {
    const { dots, shown } = paged()
    await dots()[2]!.trigger('click')
    expect(shown.value).toBe('celadon')
  })
})
