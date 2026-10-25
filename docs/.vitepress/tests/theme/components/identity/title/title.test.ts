// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import title            from '../../../../../lib/rendered/title.json' with { type: 'json' }
import { Title }        from '../../../../../theme/components/identity/title/title.ts'
import { asking, test } from '../../../../common/harness/mounting.ts'

/**
 * The widget, on the page so the focus can move among its dots, beside what
 * it says of the length picked.
 */
function built() {
  const widget = mount(Title, { attachTo: document.body })
  return {
    caption : () => widget.find('.tm-pager-head .tm-caps').text(),
    says    : () => widget.find('.tm-stack-layer:not([inert])').text(),
    value   : () => widget.find('.tm-title-value').text(),
    widget  : widget
  }
}

/**
 * Picks the length at `at` in the order by its dot.
 */
const picked = async (widget: VueWrapper, at: number): Promise<void> => {
  await widget.findAll('.tm-pager-dot')[at]!.trigger('click')
}

describe('the widget on how the title is built', () => {
  test('opens on the first length, its value, and what it measures', () => {
    const { caption, says, value } = built()
    const [first]                  = title.readings
    expect([caption(), value(), says()]).toStrictEqual([`1 of 9 · ${first!.label}`, first!.value, first!.says])
  })

  test.each([
    { from: 0, to: 8, turn: 'Back' },
    { from: 8, to: 0, turn: 'Next' },
    { from: 2, to: 3, turn: 'Next' }
  ])('turns from length $from to length $to on $turn, wrapping at either end', async ({ from, to, turn }) => {
    await asking('reduce')
    const { caption, value, widget } = built()
    await picked(widget, from)
    await widget.findAll('.tm-button').find(button => button.text().includes(turn))!.trigger('click')
    expect([caption(), value()])
      .toStrictEqual([`${to + 1} of 9 · ${title.readings[to]!.label}`, title.readings[to]!.value])
  })

  test('walks the dots as one radio group, the arrows wrapping from the first to the last', async () => {
    const { caption, widget } = built()
    await widget.find('.tm-pager-dot[aria-checked=true]').trigger('keydown', { key: 'ArrowLeft' })
    expect(caption()).toBe(`9 of 9 · ${title.readings.at(-1)!.label}`)
    expect(document.activeElement?.getAttribute('aria-label')).toBe(title.readings.at(-1)!.label)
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
