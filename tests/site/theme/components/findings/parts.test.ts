// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'

import { PARTS, Scrub, gridded } from '../../../../../docs/.vitepress/theme/components/findings/parts.tsx'
import { test }                  from '../../../common/harness/mounting.ts'

describe('the pieces the findings figures share', () => {
  test('draws the zero line apart from the other gridlines', () => {
    const lines = mount(defineComponent({
      render: () => h('svg', gridded([-10, 0, 10], value => value, 0, 100))
    }))
      .findAll('path').map(path => path.classes().join(' '))
    expect(lines).toStrictEqual([PARTS.grid(), PARTS.zero(), PARTS.grid()])
  })
})

function scrubbed(points: readonly (readonly [number, readonly [number, number]])[], across = false) {
  const at    = ref(0)
  const held  = vi.fn<(index: number) => void>()
  const marks = ref(points)
  let scrub!  : Scrub
  const shown = mount({
    setup() {
      scrub = new Scrub(at, {
        across,
        hold      : held,
        label     : 'Plot',
        marks     : computed(() => marks.value),
        release   : () => {},
        valueText : String
      })
      return () => h('svg', { ...scrub.plot, viewBox: '0 0 100 100' }, [h('circle', { 'data-index': '1' })])
    }
  }, { attachTo: document.body })
  const svg = shown.get('svg')
  vi.spyOn(svg.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100))
  Object.defineProperty(svg.element, 'viewBox', { configurable: true, value: { baseVal: { height: 100, width: 100 } } })
  svg.element.setPointerCapture = () => null
  return { at, held, marks, scrub, svg }
}

describe('the scrub plot control', () => {
  test('scrubs to the nearest mark in 2D, handles empty marks, and looks up marks by index', async () => {
    const { at, held, marks, scrub, svg } = scrubbed([[0, [10, 10]], [1, [90, 90]]])
    await svg.trigger('pointerdown', { button: 0, clientX: 85, clientY: 85, pointerId: 1 })
    await svg.trigger('pointermove', { clientX: 12, clientY: 12, pointerId: 1 })
    await svg.trigger('pointerup', { pointerId: 1 })
    expect([at.value, held.mock.calls.at(-1), scrub.markOf(1)?.tagName, scrub.markOf(9)])
      .toStrictEqual([0, [0], 'circle', undefined])

    marks.value = []
    await svg.trigger('pointerdown', { button: 0, clientX: 50, clientY: 50, pointerId: 1 })
    await svg.trigger('pointermove', { clientX: 50, clientY: 50, pointerId: 1 })
    await svg.trigger('pointerup', { pointerId: 1 })
    expect(at.value).toBe(0)
  })

  test('matches marks by horizontal x distance alone when across is set', async () => {
    const { at, svg } = scrubbed([[0, [10, 90]], [1, [80, 10]]], true)
    await svg.trigger('pointerdown', { button: 0, clientX: 78, clientY: 95, pointerId: 1 })
    await svg.trigger('pointerup', { pointerId: 1 })
    expect(at.value).toBe(1)
  })
})
