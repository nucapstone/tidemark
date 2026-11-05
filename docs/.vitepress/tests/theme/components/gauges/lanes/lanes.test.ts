// @vitest-environment happy-dom
import { mount }                   from '@vue/test-utils'
import { describe, expect }        from 'vitest'
import { type VNode, h, nextTick } from 'vue'

import { FetchLanes }                                    from '../../../../../theme/components/gauges/lanes/lanes.tsx'
import { measuring, overfineOn, resizing, seeing, test } from '../../../../common/harness/mounting.ts'

/**
 * The section's own words, a line before its table, the table, and a line
 * after it.
 */
const WORDS = (): VNode[] => [h('p', 'before'), h('table', 'every fetch'), h('p', 'after')]

/**
 * The fetch's lanes on the page over the section's words, beside a way to tell
 * the widget it has come into view.
 */
function shown(words: () => VNode[] = WORDS) {
  const seen   = seeing()
  measuring()
  const widget = mount(FetchLanes, { attachTo: document.body, slots: { default: words } })
  return { seen, widget }
}

describe('the fetch’s lanes in their section', () => {
  test('stand where the section’s table stands, with the table folded shut beneath them', () => {
    const { widget } = shown()
    expect([...widget.element.children].map(child => [child.tagName, (child as HTMLElement).dataset.frame !== undefined])).toStrictEqual([
      ['P', false], ['DIV', true], ['DETAILS', false], ['P', false]
    ])
  })

  test('set every word ahead of them in a section holding no table', () => {
    const { widget } = shown(() => [h('p', 'only')])
    expect([widget.find('p').text(), widget.find('details').exists()]).toStrictEqual(['only', false])
  })

  test('key the drawing’s lines by the answer each carries', () => {
    const { widget } = shown()
    expect(widget.findAll('.tm-mark-key-name').map(entry => entry.text()))
      .toStrictEqual(['Yes', 'No', 'Not taken'])
  })

  test('offer to set the answers back only once one has been taken', async () => {
    const { widget } = shown()
    const reset      = widget.find('[data-reset]')
    const everyday   = reset.classes('invisible')
    await widget.find('[data-seat="differs"] [data-answer="no"]').trigger('click')
    const taken = reset.classes('invisible')
    await reset.trigger('click')
    expect([everyday, taken, reset.classes('invisible')]).toStrictEqual([true, false, true])
  })
})

describe('the fetch’s lanes at each width', () => {
  test('list the route alone in a column too narrow for the lanes, and draw them again past it', async () => {
    const resize     = resizing()
    const { widget } = shown()
    await resize(342)
    const narrow = [widget.find('ol').exists(), widget.find('[data-plate]').exists()]
    await resize(688)
    expect([narrow, widget.find('[data-plate]').exists()]).toStrictEqual([[true, false], true])
  })

  test('draw the lanes before the column is measured', () => {
    const { widget } = shown()
    expect(widget.find('[data-plate]').exists()).toBe(true)
  })
})

describe('the dot on the fetch’s lanes', () => {
  test('plays down the route once the lanes come into view', async () => {
    const { seen, widget } = shown()
    await nextTick()
    const resting = widget.find('[data-play]').text()
    await seen(true)
    expect([resting, widget.find('[data-play]').text()]).toStrictEqual(['Replay', 'Pause'])
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(shown().widget)).toStrictEqual([])
  })
})
