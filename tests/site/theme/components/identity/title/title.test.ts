// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import title            from '../../../../../../docs/.vitepress/lib/rendered/title.json' with { type: 'json' }
import { Title }        from '../../../../../../docs/.vitepress/theme/components/identity/title/title.tsx'
import { asking, test } from '../../../../common/harness/mounting.ts'

/**
 * The widget, on the page so the focus can move among its dots, beside what
 * it says of the length picked.
 */
function built() {
  const widget = mount(Title, { attachTo: document.body })
  return {
    caption : () => widget.find('[data-pagination-root] .caps').text(),
    says    : () => widget.find('.tm-stack-layer:not([inert])').text(),
    value   : () => widget.element.children[2]!.textContent,
    widget  : widget
  }
}

/**
 * Picks the length at `at` in the order by its dot.
 */
const picked = async (widget: VueWrapper, at: number): Promise<void> => {
  await widget.findAll('[data-pagination-item]')[at]!.trigger('click')
}

describe('the widget on how the title is built', () => {
  test('opens on the first length, its value, and what it measures', () => {
    const { caption, says, value } = built()
    const [first]                  = title.readings
    expect([caption(), value(), says()]).toStrictEqual([`1 of 9 · ${first!.label}`, first!.value, first!.says])
  })

  test.each([
    { from: 3, to: 2, turn: 'prev' },
    { from: 2, to: 3, turn: 'next' },
    { from: 0, to: 0, turn: 'prev' },
    { from: 8, to: 8, turn: 'next' }
  ])('turns from length $from to length $to on $turn, stopping at either end', async ({ from, to, turn }) => {
    await asking('reduce')
    const { caption, value, widget } = built()
    await picked(widget, from)
    await widget.get(`[data-pagination-${turn}-trigger]`).trigger('click')
    expect([caption(), value()])
      .toStrictEqual([`${to + 1} of 9 · ${title.readings[to]!.label}`, title.readings[to]!.value])
  })

})

describe('the value the widget reads out', () => {
  test('counts toward a new value for a reader who welcomes motion', async () => {
    const { value, widget } = built()
    await picked(widget, 1)
    expect(value()).toBe(title.readings[0]!.value)
  })

  test('lands on a new value at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const { value, widget } = built()
    await picked(widget, 1)
    expect(value()).toBe(title.readings[1]!.value)
  })

  test('writes the file’s two sides as the file states them', async () => {
    const { value, widget } = built()
    await picked(widget, 8)
    expect(value()).toBe('1023 × 244')
  })
})
