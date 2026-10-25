// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { ref }              from 'vue'

import { Choice } from '../../../theme/controls/choice.ts'
import { pager }  from '../../../theme/controls/pager.ts'
import { test }   from '../../common/harness/mounting.ts'

const HUES = ['toronto', 'cashmere', 'celadon'] as const

/**
 * A pager over the three hues showing `cashmere`, naming each as `named`
 * does, beside every step its turns ask for.
 */
function paged(named?: (hue: string) => string) {
  const shown  = ref<string>('cashmere')
  const turned = [] as number[]
  const choice = new Choice(shown, HUES)
  const paging = mount({
    render: () => pager({
      choice : choice,
      items  : HUES,
      label  : 'Hues',
      named  : named,
      shown  : shown.value,
      turn   : by => { turned.push(by) }
    })
  })
  return { paging, shown, turned }
}

describe('a pager', () => {
  test('names the item shown and its place in the run', () => {
    expect(paged().paging.find('.tm-pager-head > .tm-caps').text()).toBe('2 of 3 · cashmere')
  })

  test('turns back and on by one item from its buttons', async () => {
    const { paging, turned } = paged()
    const [back, next]       = paging.findAll('.tm-pager-turns .tm-button')
    await back!.trigger('click')
    await next!.trigger('click')
    expect(turned).toStrictEqual([-1, 1])
  })

  test('sets a dot for every item as one radio group, named as the widget names them', () => {
    const { paging } = paged(hue => hue.toUpperCase())
    expect(paging.find('[role=radiogroup]').attributes('aria-label')).toBe('Hues')
    expect(paging.findAll('.tm-pager-dot').map(dot => [dot.attributes('aria-label'), dot.attributes('title')]))
      .toStrictEqual(HUES.map(hue => [hue.toUpperCase(), hue.toUpperCase()]))
  })

  test('takes the dot a reader clicks as the item shown', async () => {
    const { paging, shown } = paged()
    await paging.findAll('.tm-pager-dot')[2]!.trigger('click')
    expect(shown.value).toBe('celadon')
  })
})
