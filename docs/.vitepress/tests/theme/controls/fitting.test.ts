// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, withDirectives } from 'vue'

import { type Fitting, vFit } from '../../../theme/controls/fitting.ts'
import { test }               from '../../common/harness/mounting.ts'

/**
 * A paragraph fitting the readings `fitting` holds, whose readings a test can
 * change after it mounts.
 */
function fitted(fitting: Fitting) {
  const held = ref(fitting)
  const page = mount(
    defineComponent({ setup: () => () => withDirectives(h('p'), [[vFit, held.value]]) }),
    { attachTo: document.body }
  )
  return { held, page, shown: () => page.find('p').element.innerHTML }
}

/**
 * Gives every element a box `room` characters wide, as though a character of
 * the page's face were one unit across, so a reading longer than `room` runs
 * past its box.
 */
function boxed(room: number): void {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(room)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
    .mockImplementation(function measured(this: HTMLElement) {
      return this.textContent!.length
    })
}

describe('fitting readings into an element', () => {
  test('sets the longest where the element has no box yet to measure', () => {
    expect(fitted({ readings: ['a long reading', 'short'] }).shown()).toBe('a long reading')
  })

  test('sets the longest reading that fits whole in the element’s box', () => {
    boxed(8)
    expect(fitted({ readings: ['a long reading', 'shorter', 'tiny'] }).shown()).toBe('shorter')
  })

  test.for([
    { last: true, shown: 'still long' },
    { last: false, shown: '' }
  ])('keeps the shortest where none fits only where last is $last', ({ last, shown }) => {
    boxed(3)
    expect(fitted({ last, readings: ['a long reading', 'still long'] }).shown()).toBe(shown)
  })

  test('sets backticked spans as code and marks the words asked for, whatever their case', () => {
    expect(fitted({ marks: ['port', ''], readings: ['`uv run` in Portland'] }).shown())
      .toBe('<code>uv run</code> in <mark>Port</mark>land')
  })

  test('fits again as its readings change', async () => {
    const { held, shown } = fitted({ readings: ['first'] })
    held.value = { readings: ['second'] }
    await nextTick()
    expect(shown()).toBe('second')
  })

  test('fits again as its width changes, and stops watching once it leaves the page', () => {
    let resized: (() => void) | undefined
    const watching = { disconnect: vi.fn<() => void>(), observe: vi.fn<() => void>() }
    vi.stubGlobal('ResizeObserver', vi.fn(function observer(run: () => void) {
      resized = run
      return watching
    }))
    const { page, shown } = fitted({ readings: ['a long reading', 'short'] })
    boxed(6)
    resized!()
    expect(shown()).toBe('short')
    page.unmount()
    expect(watching.disconnect).toHaveBeenCalledOnce()
  })
})
