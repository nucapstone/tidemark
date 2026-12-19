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

function stripOf(initial: string | null, options: ConstructorParameters<typeof Tabs>[1], link = false) {
  const active = ref<string | null>(initial)
  let control! : Tabs
  const shown  = mount({
    setup() {
      control = new Tabs(active, options)
      return () => h('div', control.root, [
        h('div', control.list, VIEWS.map(view => h(link ? 'a' : 'button', control.trigger(view, { link }), view))),
        ...VIEWS.map(view => h('div', control.panel(view, link), `panel-${view}`))
      ])
    }
  }, { attachTo: document.body })
  return { active, control, shown, triggers: shown.findAll<HTMLElement>('[role="tab"]') }
}

describe('vertical and manual tab navigation', () => {
  test('supports vertical reversed manual tabs, link triggers, keepMounted panels, and setValue', async () => {
    const { active, control, shown, triggers } = stripOf('one', {
      activationMode : 'manual',
      loopFocus      : false,
      orientation    : 'vertical',
      reversed       : true
    }, true)
    const panels = shown.findAll('[role="tabpanel"]')
    expect([control.value, control.selected('one'), triggers[0]!.attributes('type'), panels[1]!.attributes('hidden')])
      .toStrictEqual(['one', true, undefined, undefined])

    triggers[0]!.element.focus()
    await triggers[0]!.trigger('keydown', { key: 'ArrowUp' })
    expect([active.value, document.activeElement]).toStrictEqual(['one', triggers[1]!.element])
    await triggers[1]!.trigger('keydown', { key: 'ArrowDown' })
    await triggers[0]!.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(triggers[0]!.element)
    control.setValue('three')
    expect(active.value).toBe('three')
  })

  test('steps vertical and horizontal strips on matching arrows and ignores cross-axis keys', async () => {
    const vertical = stripOf('one', { orientation: 'vertical' })
    vertical.triggers[0]!.element.focus()
    await vertical.triggers[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(vertical.active.value).toBe('two')
    await vertical.triggers[1]!.trigger('keydown', { key: 'ArrowUp' })
    expect(vertical.active.value).toBe('one')

    const horizontal = stripOf('two', {})
    horizontal.triggers[1]!.element.focus()
    await horizontal.triggers[1]!.trigger('keydown', { key: 'ArrowLeft' })
    await horizontal.triggers[0]!.trigger('keydown', { key: 'ArrowUp' })
    expect(horizontal.active.value).toBe('one')
  })
})
