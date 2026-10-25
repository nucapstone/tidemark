// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref }           from 'vue'

import { Grip, type Start } from '../../../theme/controls/grip.ts'
import { test }             from '../../common/harness/mounting.ts'

/**
 * A grip holding `from` between 0 and 100 in steps of 5, its slider inside
 * its track, reading the pointer through `fromPointer`, by default as a place
 * along a track 200 pixels wide.
 */
function gripped(from = 50, fromPointer = (event: PointerEvent, _start: Start) => event.clientX / 2) {
  const value = ref(from)
  const grip  = new Grip(value, {
    fromPointer : fromPointer,
    label       : 'Seam',
    max         : 100,
    min         : 0,
    step        : 5,
    valueText   : at => `${at}%`
  })
  const track = mount({
    render: () => h('div', { class: 'track', ...grip.track }, [h('span', grip.slider)])
  }, { attachTo: document.body })
  return { grip, slider: track.find('[role=slider]'), track, value }
}

describe('a grip’s slider', () => {
  test('names its slider, its bounds, and its value as a screen reader reads them', () => {
    const { slider } = gripped()
    expect(['aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext', 'tabindex']
      .map(name => slider.attributes(name))).toStrictEqual(['Seam', '0', '100', '50', '50%', '0'])
  })

  test.each([
    { from: 50, key: 'ArrowRight', to: 55  },
    { from: 50, key: 'ArrowUp',    to: 55  },
    { from: 50, key: 'ArrowLeft',  to: 45  },
    { from: 50, key: 'ArrowDown',  to: 45  },
    { from: 98, key: 'ArrowRight', to: 100 },
    { from: 3,  key: 'ArrowLeft',  to: 0   },
    { from: 50, key: 'Home',       to: 0   },
    { from: 50, key: 'End',        to: 100 }
  ])('steps from $from to $to on $key, sweeping there', async ({ from, key, to }) => {
    const { grip, slider, value } = gripped(from)
    await slider.trigger('keydown', { key })
    expect([value.value, grip.sweeping.value]).toStrictEqual([to, true])
  })

  test('leaves a key that moves no value to the page', () => {
    const { slider, value } = gripped()
    const pressed           = new KeyboardEvent('keydown', { cancelable: true, key: 'Tab' })
    slider.element.dispatchEvent(pressed)
    expect([value.value, pressed.defaultPrevented]).toStrictEqual([50, false])
  })
})

describe('a grip’s track', () => {
  test('places the value where the track is pressed, then follows a drag directly', async () => {
    const { grip, track, value } = gripped()
    await track.trigger('pointerdown', { button: 0, clientX: 60, pointerId: 1 })
    expect([value.value, grip.sweeping.value, grip.dragging.value]).toStrictEqual([30, true, true])
    await track.trigger('pointermove', { clientX: 80, pointerId: 1 })
    expect([value.value, grip.sweeping.value]).toStrictEqual([40, false])
    expect(document.activeElement?.getAttribute('role')).toBe('slider')
  })

  test.each(['pointerup', 'pointercancel', 'lostpointercapture'])('ends the drag on %s', async ended => {
    const { grip, track, value } = gripped()
    await track.trigger('pointerdown', { button: 0, clientX: 60, pointerId: 1 })
    await track.trigger(ended, { pointerId: 1 })
    await track.trigger('pointermove', { clientX: 180, pointerId: 1 })
    expect([value.value, grip.dragging.value]).toStrictEqual([30, false])
  })

  test('moves by how far the pointer travels where it reads the drag from its start', async () => {
    const { track, value } = gripped(50, (event, start) => start.value + event.clientX - start.x)
    await track.trigger('pointerdown', { button: 0, clientX: 10, pointerId: 1 })
    expect(value.value).toBe(50)
    await track.trigger('pointermove', { clientX: 30, pointerId: 1 })
    expect(value.value).toBe(70)
  })

  test.each([
    { pans: undefined, touch: 'none'  },
    { pans: true,      touch: 'pan-y' }
  ])('keeps a touch drag on the track for itself, passing up and down to the page where it pans: $touch', ({
    pans,
    touch
  }) => {
    const grip = new Grip(ref(50), { fromPointer: () => 0, label: 'Seam', max: 100, min: 0, pans, step: 5 })
    expect(grip.track.style.touchAction).toBe(touch)
  })

  test('leaves a press with any button but the main one alone', async () => {
    const { grip, track, value } = gripped()
    await track.trigger('pointerdown', { button: 2, clientX: 60, pointerId: 1 })
    expect([value.value, grip.dragging.value]).toStrictEqual([50, false])
  })
})
