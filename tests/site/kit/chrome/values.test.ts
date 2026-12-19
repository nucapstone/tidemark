// @vitest-environment happy-dom
import { STAMPED, aroundTable, everyValue, tableIn } from '@tidemark/kit/chrome'
import { mount }                                     from '@vue/test-utils'
import { describe, expect, it }                      from 'vitest'
import { defineComponent, h }                        from 'vue'

/**
 * A widget standing over a table of every value it shows, folded shut
 * beneath it.
 */
const folded = () => mount(defineComponent({ setup: () => () => everyValue(() => [h('table', 'every value')]) }))

describe('the fold beneath a widget', () => {
  it('opens on a ring holding a plus beside its words, hidden from a screen reader', () => {
    const summary = folded().get('summary')
    expect([summary.text(), summary.get('.tm-values-ring').attributes('aria-hidden'), summary.findAll('.tm-values-bar')])
      .toMatchObject(['Every value as a table', 'true', { length: 2 }])
  })

  it('sets nothing where the widget stands over no table', () => {
    expect(everyValue()).toBeNull()
  })

  it('accepts a custom summary label when a caller names its own fold', () => {
    const custom = mount(defineComponent({ setup: () => () => everyValue(() => [h('ul', 'items')], 'Every source’s notice in full') }))
    expect(custom.get('summary').text()).toBe('Every source’s notice in full')
  })

  it('stands a stamp beside the fold, leaving its summary free of any control', () => {
    const page = mount(defineComponent({ setup: () => () => everyValue(() => [h('table', 'every value')]) }), {
      global: { provide: { [STAMPED as symbol]: () => h('button', 'stamp') } }
    })
    expect([page.classes('tm-values-stamped'), page.find('.tm-values + button').text(), page.find('summary button').exists()])
      .toStrictEqual([true, 'stamp', false])
  })
})

describe('a section’s words around the table a widget stands in for', () => {
  it('splits into the words before the table, the table, and the words after it', () => {
    const { after, before, table } = aroundTable(() => [
      h('p', 'one'), h('table', 'grid'), h('p', 'two'), h('p', 'three')
    ])
    expect([before.map(word => word.children), table?.().map(word => word.type), after.length])
      .toStrictEqual([['one'], ['table'], 2])
  })

  it('takes the block the renderer sets a table in as the table, folding the block whole', () => {
    const block = h('div', { class: 'tm-scrolled' }, [h('table', 'grid')])
    const { after, before, table } = aroundTable(() => [h('p', 'one'), block, h('p', 'two')])
    expect([before.length, table?.(), after.length, tableIn(block)?.children]).toStrictEqual([1, [block], 1, 'grid'])
  })

  it('finds no table in a word holding none', () => {
    expect([tableIn(h('div', [h('p', 'one')])), tableIn(h('p', 'one')), tableIn()]).toStrictEqual([undefined, undefined, undefined])
  })

  it('sets every word before the widget where the section holds no table', () => {
    const { after, before, table } = aroundTable(() => [h('p', 'one')])
    expect([after, before.map(word => word.type), table]).toStrictEqual([[], ['p'], undefined])
  })

  it('splits nothing where the widget takes in no words', () => {
    expect(aroundTable()).toStrictEqual({ after: [], before: [] })
  })
})
