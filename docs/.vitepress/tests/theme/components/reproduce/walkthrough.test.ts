// @vitest-environment happy-dom
import { type VueWrapper, mount }      from '@vue/test-utils'
import { describe, expect, vi }        from 'vitest'
import { defineComponent, h, markRaw } from 'vue'

/**
 * VitePress hands a component the reader's scheme, the page's title, and the
 * releases a replay rebuilds only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData: () => ({
    isDark : { value: false },
    page   : { value: { title: 'Reproduce' } },
    theme  : { value: { replayable: [{ bytes: 5.3e9, tag: '1.3.0' }, { bytes: 5.1e9, tag: '1.2.0' }] } }
  })
}))

import { STARTING }    from '../../../../lib/shared/site/constants.ts'
import { LEGS }        from '../../../../theme/components/reproduce/steps.tsx'
import { Walkthrough } from '../../../../theme/components/reproduce/walkthrough.tsx'
import { after, test } from '../../../common/harness/mounting.ts'

/**
 * A widget standing in for each drawing a step previews.
 */
const drawing = markRaw(defineComponent({ setup: () => () => h('div') }))

/**
 * The walkthrough, mounted on the page.
 */
const walked = (): VueWrapper =>
  mount(Walkthrough, {
    attachTo : document.body,
    props    : { title: STARTING, widgets: { heights: drawing, residuals: drawing, shelf: drawing } }
  })

/**
 * The text of the last piece of each open step's body, its Next press
 * wherever a step follows.
 */
const feet = (shown: VueWrapper): string[] =>
  shown.findAll('[role="region"] > div').map(panel => panel.element.lastElementChild?.textContent ?? '')

describe('the walkthrough', () => {
  test('titles its chart with the page’s section over its own name, as the page’s one heading', () => {
    const titled = walked().find('header hgroup')
    expect([titled.find('p').text(), titled.find('h1').text()]).toStrictEqual(['Reproduce', STARTING])
  })

  test('opens on the first step every machine runs', () => {
    expect(walked().findAll('[aria-expanded="true"]').map(head => head.text())).toStrictEqual([
      expect.stringContaining(LEGS[1]!('1.3.0').title)
    ])
  })

  test('ends every open step on its Next press, the last step on none', async () => {
    const shown = walked()
    for (const head of shown.findAll('[aria-controls]')) (head.element as HTMLElement).click()
    await after(0)
    const titles = LEGS.map(leg => leg('1.3.0').title)
    expect(feet(shown)).toStrictEqual([
      ...titles.slice(1).map(title => `Next${title}`),
      expect.not.stringMatching(/^Next/u)
    ])
  })

  test('opens a step at a press on its buoy', async () => {
    const shown = walked()
    await shown.findAll('li > span')[3]!.trigger('click')
    expect(shown.find('[aria-expanded="true"]').attributes('aria-controls')).toMatch(/-panel-3$/u)
  })

  test('opens the step after an open one at its Next press', async () => {
    const shown = walked()
    await shown.find('[role="region"] button.group').trigger('click')
    expect(shown.find('[aria-expanded="true"]').attributes('aria-controls')).toMatch(/-panel-2$/u)
  })
})
