// @vitest-environment happy-dom
import { Slider }               from '@tidemark/kit/controls'
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h, ref }               from 'vue'

import { test } from '../../common/harness/mounting.ts'

function placed(initial: number, options: { largeStep?: number, max: number, step: number, valueText?: (now: number) => string }) {
  const value = ref(initial)
  const shown = mount({
    setup() {
      const slider = new Slider(value, { label: 'Radius', min: 0, pans: true, ...options })
      return () => h('div', slider.root, [
        h('div', { ...slider.track, 'data-track': '' }, [h('span', slider.thumb)])
      ])
    }
  }, { attachTo: document.body })
  return { shown, value }
}

describe('the slider control', () => {
  test('steps on arrow keys, PageUp, PageDown, Home, and End with aria-orientation and valuetext', async () => {
    const { shown, value } = placed(20, { largeStep: 10, max: 60, step: 2, valueText: now => `${now} km` })
    const thumb            = shown.get('[role="slider"]')
    expect([thumb.attributes('aria-orientation'), thumb.attributes('aria-valuetext')])
      .toStrictEqual(['horizontal', '20 km'])
    await thumb.trigger('keydown', { key: 'ArrowRight' })
    expect(value.value).toBe(22)
    await thumb.trigger('keydown', { key: 'PageUp' })
    expect(value.value).toBe(32)
    await thumb.trigger('keydown', { key: 'PageDown' })
    expect(value.value).toBe(22)
    await thumb.trigger('keydown', { key: 'End' })
    expect(value.value).toBe(60)
    await thumb.trigger('keydown', { key: 'Home' })
    expect(value.value).toBe(0)
  })

  test('places and drags the value along the track on pointer press and move', async () => {
    const { shown, value } = placed(0, { max: 100, step: 1 })
    const track            = shown.get('[data-track]')
    vi.spyOn(track.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 10))
    track.element.setPointerCapture = () => null
    await track.trigger('pointerdown', { button: 0, clientX: 50, pointerId: 1 })
    expect(value.value).toBe(25)
    await track.trigger('pointermove', { clientX: 150, pointerId: 1 })
    expect(value.value).toBe(75)
    await track.trigger('pointerup', { pointerId: 1 })
  })
})

describe('the slider control in RTL', () => {
  test('reverses horizontal pointer drag and arrow keys inside a dir="rtl" container', async () => {
    const value = ref(20)
    const shown = mount({
      setup() {
        const slider = new Slider(value, { label: 'Radius', max: 100, min: 0, step: 5 })
        return () => h('div', { dir: 'rtl' }, [
          h('div', slider.root, [
            h('div', { ...slider.track, 'data-track': '' }, [h('span', slider.thumb)])
          ])
        ])
      }
    }, { attachTo: document.body })

    const track = shown.get('[data-track]')
    const thumb = shown.get('[role="slider"]')
    vi.spyOn(track.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 10))
    track.element.setPointerCapture = () => null
    await track.trigger('pointerdown', { button: 0, clientX: 50, pointerId: 1 })
    expect(value.value).toBe(75)
    await track.trigger('pointermove', { clientX: 150, pointerId: 1 })
    expect(value.value).toBe(25)
    await track.trigger('pointerup', { pointerId: 1 })
    await thumb.trigger('keydown', { key: 'ArrowLeft' })
    expect(value.value).toBe(30)
    await thumb.trigger('keydown', { key: 'ArrowRight' })
    expect(value.value).toBe(25)
  })
})
