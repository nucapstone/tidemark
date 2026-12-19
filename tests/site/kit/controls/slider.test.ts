// @vitest-environment happy-dom
import { Slider }               from '@tidemark/kit/controls'
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h, ref }               from 'vue'

import { test } from '../../common/harness/mounting.ts'

function placed(initial: number, options: {
  fromPointer? : (event: PointerEvent) => number
  largeStep?   : number
  max          : number
  onEnd?       : (now: number) => void
  orientation? : 'horizontal' | 'vertical'
  step?        : number
  valueText?   : (now: number) => string
}) {
  const value  = ref(initial)
  let control! : Slider
  const shown  = mount({
    setup() {
      control = new Slider(value, { label: 'Radius', min: 0, pans: true, ...options })
      return () => h('div', control.root, [
        h('div', { ...control.track, 'data-track': '' }, [h('span', control.thumb)])
      ])
    }
  }, { attachTo: document.body })
  return { control, shown, value }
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
    const ended            = vi.fn<(now: number) => void>()
    const { shown, value } = placed(0, { max: 100, onEnd: ended, step: 1 })
    const track            = shown.get('[data-track]')
    const thumb            = shown.get('[role="slider"]')
    vi.spyOn(track.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 10))
    track.element.setPointerCapture = () => null
    await track.trigger('pointermove', { clientX: 80, pointerId: 1 })
    await track.trigger('pointerup', { pointerId: 1 })
    await track.trigger('pointerdown', { button: 2, clientX: 80, pointerId: 1 })
    expect(value.value).toBe(0)
    await track.trigger('pointerdown', { button: 0, clientX: 50, pointerId: 1 })
    expect([value.value, thumb.attributes('data-dragging')]).toStrictEqual([25, ''])
    await track.trigger('pointermove', { clientX: 150, pointerId: 1 })
    expect(value.value).toBe(75)
    await track.trigger('pointerup', { pointerId: 1 })
    expect([ended.mock.calls, thumb.attributes('data-dragging')]).toStrictEqual([[[75]], undefined])
    await thumb.trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    await thumb.trigger('keydown', { key: 'Tab' })
    expect(value.value).toBe(85)
  })
})

describe('vertical and custom slider tracks', () => {
  test('maps vertical tracks, zero-sized tracks, custom mappers, and setValue', async () => {
    const { control, shown, value } = placed(50, { max: 100, orientation: 'vertical' })
    const track                     = shown.get('[data-track]')
    const rect                      = vi.spyOn(track.element, 'getBoundingClientRect')
    track.element.setPointerCapture = () => null
    rect.mockReturnValue(new DOMRect(0, 0, 10, 0))
    await track.trigger('pointerdown', { button: 0, clientY: 50, pointerId: 1 })
    await track.trigger('pointerup', { pointerId: 1 })
    expect(value.value).toBe(50)

    rect.mockReturnValue(new DOMRect(0, 0, 10, 200))
    await track.trigger('pointerdown', { button: 0, clientY: 50, pointerId: 1 })
    await track.trigger('pointerup', { pointerId: 1 })
    expect(value.value).toBe(75)

    control.setValue(140)
    expect([value.value, control.sweeping.value]).toStrictEqual([100, false])
  })

  test('delegates to fromPointer and ignores zero-width horizontal tracks', async () => {
    const custom = placed(10, { fromPointer: event => event.clientX, max: 100 })
    const cTrack = custom.shown.get('[data-track]')
    cTrack.element.setPointerCapture = () => null
    await cTrack.trigger('pointerdown', { button: 0, clientX: 42, pointerId: 1 })
    await cTrack.trigger('pointerup', { pointerId: 1 })
    expect(custom.value.value).toBe(42)

    const flat   = placed(30, { max: 100 })
    const fTrack = flat.shown.get('[data-track]')
    vi.spyOn(fTrack.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 0, 10))
    fTrack.element.setPointerCapture = () => null
    await fTrack.trigger('pointerdown', { button: 0, clientX: 50, pointerId: 1 })
    await fTrack.trigger('pointerup', { pointerId: 1 })
    expect(flat.value.value).toBe(30)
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
