// @vitest-environment happy-dom
import { DOMWrapper, mount }    from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { speed }                          from '../../../../../../docs/.vitepress/theme/components/studies/gauge/air.ts'
import { SoundAir }                       from '../../../../../../docs/.vitepress/theme/components/studies/gauge/gauge.tsx'
import { frames, resizing, seeing, test } from '../../../../common/harness/mounting.ts'
import { offScaleIn }                     from '../../../../common/harness/served.ts'

/**
 * The two sensors on the page, the drawing laid at its own size on the screen,
 * beside the air's chip.
 */
function shown() {
  const widget  = mount(SoundAir, { attachTo: document.body })
  const drawing = widget.find('svg[role=group]').element
  vi.spyOn(drawing, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 688, 392))
  const chip = widget.find('[role=slider]')
  ;(chip.element as Element).setPointerCapture = () => {}
  return { chip, widget }
}

describe('the air under the sensors', () => {
  test('opens warm, the ultrasonic reading short while the radar reads true', () => {
    const { chip, widget } = shown()
    expect([chip.attributes('aria-valuetext'), chip.text(), widget.text()])
      .toStrictEqual(['32 degrees Celsius', 'Air 32 °C', expect.stringMatching(/\d\.\d cm short/u)])
  })

  test.each([['End', 'short'], ['Home', 'long']])('reads the ultrasonic short in warm air and long in cold, at %s reading %s', async (key, way) => {
    const { chip, widget } = shown()
    await chip.trigger('keydown', { key })
    expect(widget.text()).toMatch(new RegExp(`\\d\\.\\d cm ${way}`, 'u'))
  })

  test('holds the air at the sensor’s own where a drag lands near it, both reading true', async () => {
    const { chip, widget } = shown()
    const [cold, warm] = widget.find('path.pen-rule').attributes('d')!.match(/[\d.]+/gu)!.slice(1).map(Number)
    await new DOMWrapper(chip.element).trigger('pointerdown', { button: 0, clientX: 344, clientY: (cold! + warm!) / 2 + 20, pointerId: 1 })
    expect([chip.attributes('aria-valuetext'), widget.text().match(/reads true/gu)]).toStrictEqual(['20 degrees Celsius', ['reads true', 'reads true']])
  })

  test('takes sound at 337.868 m/s through air at 20 °C', () => {
    expect(speed(20)).toBeCloseTo(337.868, 3)
  })

  test('sends the sound’s fronts down and back as the drawing plays', async () => {
    const seen       = seeing()
    const { widget } = shown()
    await seen(true)
    const ring  = widget.find('ellipse').element as SVGEllipseElement
    const start = ring.cy.baseVal.value
    frames(1)
    expect(ring.cy.baseVal.value).not.toBe(start)
  })

  test('draws the narrow plate on a phone', async () => {
    const resize     = resizing()
    const { widget } = shown()
    await resize(342)
    expect(widget.find('svg[role=group]').attributes('viewBox')).toBe('0 0 342 370')
  })
})

describe('the widget as the server renders it', () => {
  test('holds the air over the gauge to a fixed count of places and declared opacities', async () => {
    expect(await offScaleIn(SoundAir)).toStrictEqual([])
  })
})
