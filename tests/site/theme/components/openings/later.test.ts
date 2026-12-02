// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { type VNode, h }        from 'vue'

import { drawnLater } from '../../../../../docs/.vitepress/theme/components/openings/later.ts'

describe('a drawing loaded apart from the theme', () => {
  const Later = drawnLater(() => Promise.resolve((words?: () => VNode[]) => h('section', { class: 'drawn' }, words?.())))

  it('sets the attributes the figure gives it on the root it draws, beside the words it wraps', async () => {
    const drawn = mount(() => h(Later, { 'data-visual': 'cadence' }, { default: () => [h('p', 'The words.')] }))
    await flushPromises()
    expect([drawn.get('section').attributes('data-visual'), drawn.get('section.drawn > p').text()])
      .toStrictEqual(['cadence', 'The words.'])
  })
})
