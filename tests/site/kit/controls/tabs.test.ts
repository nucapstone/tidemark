// @vitest-environment happy-dom
import { Tabs }             from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref }           from 'vue'

import { test } from '../../common/harness/mounting.ts'

const VIEWS = ['one', 'two', 'three'] as const

describe('the tabs control', () => {
  test('wires tablist, tab, and tabpanel roles with roving tabindex and arrow navigation', async () => {
    const active = ref<string | null>('one')
    const shown  = mount({
      setup() {
        const tabs = new Tabs(active, { label: 'Views' })
        return () => h('div', tabs.root, [
          h('div', tabs.list, VIEWS.map(view => h('button', tabs.trigger(view), view))),
          ...VIEWS.map(view => h('div', tabs.panel(view), `panel-${view}`))
        ])
      }
    }, { attachTo: document.body })

    const triggers = shown.findAll<HTMLButtonElement>('[role="tab"]')
    expect(triggers.map(each => [each.attributes('aria-selected'), each.attributes('tabindex')]))
      .toStrictEqual([['true', '0'], ['false', '-1'], ['false', '-1']])
    triggers[0]!.element.focus()
    await triggers[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect([active.value, document.activeElement]).toStrictEqual(['two', triggers[1]!.element])
    await triggers[1]!.trigger('keydown', { key: 'End' })
    expect([active.value, document.activeElement]).toStrictEqual(['three', triggers[2]!.element])
    await triggers[2]!.trigger('keydown', { key: 'Home' })
    expect([active.value, document.activeElement]).toStrictEqual(['one', triggers[0]!.element])
  })

  test('omits aria-controls when panels is false and keeps a fallback tab focusable when value is null', () => {
    const active = ref<string | null>(null)
    const shown  = mount({
      setup() {
        const tabs = new Tabs(active, { label: 'Views', panels: false })
        return () => h('div', tabs.root, [
          h('div', tabs.list, VIEWS.map((view, index) => h('button', tabs.trigger(view, { fallback: index === 0 }), view)))
        ])
      }
    }, { attachTo: document.body })

    const triggers = shown.findAll<HTMLButtonElement>('[role="tab"]')
    expect(triggers.map(each => [each.attributes('aria-controls'), each.attributes('tabindex')]))
      .toStrictEqual([[undefined, '0'], [undefined, '-1'], [undefined, '-1']])
  })
})
