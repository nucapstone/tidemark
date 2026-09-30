// @vitest-environment happy-dom
import { mount }                   from '@vue/test-utils'
import { describe, expect, vi }    from 'vitest'
import { type VNode, h, nextTick } from 'vue'

import { FetchLanes }                from '../../../../../theme/components/gauges/lanes/lanes.ts'
import { measuring, resizing, test } from '../../../../common/mounting.ts'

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
  const watching: ((entries: Partial<IntersectionObserverEntry>[]) => void)[] = []
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (typeof watching)[number]) { watching.push(callback) }
    disconnect(): void {}
    observe(): void {}
  })
  measuring()
  const widget = mount(FetchLanes, { attachTo: document.body, slots: { default: words } })
  const seen   = async (): Promise<void> => {
    for (const told of watching) told([{ isIntersecting: true, time: 0 }])
    await nextTick()
  }
  return { seen, widget }
}

describe('the fetch’s lanes in their section', () => {
  test('stand where the section’s table stands, with the table folded shut beneath them', () => {
    const { widget } = shown()
    expect([...widget.element.children].map(child => [child.tagName, child.className])).toStrictEqual([
      ['P', ''], ['DIV', 'tm-lanes-frame'], ['DETAILS', 'tm-values'], ['P', '']
    ])
  })

  test('set every word ahead of them in a section holding no table', () => {
    const { widget } = shown(() => [h('p', 'only')])
    expect([widget.find('p').text(), widget.find('details').exists()]).toStrictEqual(['only', false])
  })

  test('key the drawing’s lines by the answer each carries', () => {
    const { widget } = shown()
    expect(widget.findAll('.tm-lanes-key > span').map(entry => entry.text()))
      .toStrictEqual(['Yes', 'No', 'Not taken'])
  })

  test('offer to set the answers back only once one has been taken', async () => {
    const { widget } = shown()
    const reset      = widget.find('.tm-lanes-reset')
    const everyday   = reset.attributes('style')
    await widget.find('[data-seat="differs"] [data-answer="no"]').trigger('click')
    const taken = reset.attributes('style')
    await reset.trigger('click')
    expect([everyday, taken, reset.attributes('style')])
      .toStrictEqual(['visibility: hidden;', 'visibility: visible;', 'visibility: hidden;'])
  })
})

describe('the fetch’s lanes at each width', () => {
  test('list the route alone in a column too narrow for the lanes, and draw them again past it', async () => {
    const resize     = resizing()
    const { widget } = shown()
    await resize(342)
    const narrow = [widget.find('.tm-lanes-spine').exists(), widget.find('.tm-lanes-plate').exists()]
    await resize(688)
    expect([narrow, widget.find('.tm-lanes-plate').exists()]).toStrictEqual([[true, false], true])
  })

  test('draw the lanes before the column is measured', () => {
    const { widget } = shown()
    expect(widget.find('.tm-lanes-plate').exists()).toBe(true)
  })
})

describe('the dot on the fetch’s lanes', () => {
  test('plays down the route once the lanes come into view', async () => {
    const { seen, widget } = shown()
    await nextTick()
    const resting = widget.find('.tm-lanes-play').text()
    await seen()
    expect([resting, widget.find('.tm-lanes-play').text()]).toStrictEqual(['Replay', 'Pause'])
  })
})
