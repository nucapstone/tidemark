// @vitest-environment happy-dom
import { DOMWrapper, mount }    from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { WrongHeight }            from '../../../../../../docs/.vitepress/theme/components/studies/height/height.tsx'
import { asking, resizing, test } from '../../../../common/harness/mounting.ts'
import { offScaleIn }             from '../../../../common/harness/served.ts'

/**
 * The gauge on the page, its drawing laid at its own size on the screen,
 * beside the grip on its height on record and the grip on its record.
 */
function shown() {
  const widget  = mount(WrongHeight, { attachTo: document.body })
  const drawing = widget.find('svg[role=group]').element
  vi.spyOn(drawing, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 688, 362))
  const tag    = widget.find('[role=slider]')
  const record = new DOMWrapper(widget.find('path.stroke-transparent').element)
  for (const one of [tag, record]) (one.element as Element).setPointerCapture = () => {}
  return { record, tag, widget }
}

describe('the height on record', () => {
  test('opens at the 43 mm of Rodrigues, sized beside a pass', () => {
    const { tag, widget } = shown()
    expect([tag.attributes('aria-valuetext'), widget.find('svg').text()]).toStrictEqual(['On record 43 millimeters above the sensor', expect.stringContaining('43 mm')])
  })

  test('sizes no gap once the record and the sensor agree', async () => {
    await asking('reduce')
    const { tag, widget } = shown()
    await tag.trigger('keydown', { key: 'Home' })
    expect(widget.find('svg').text()).not.toMatch(/\d mm/u)
  })

  test('moves to where a drag takes it up the piling', async () => {
    const { tag } = shown()
    await new DOMWrapper(tag.element).trigger('pointerdown', { button: 0, clientX: 656, clientY: 78 - 30 * 0.5, pointerId: 1 })
    expect(tag.attributes('aria-valuetext')).toBe('On record 30 millimeters above the sensor')
  })

  test('moves the whole record with a drag along it', async () => {
    const { record, tag } = shown()
    await record.trigger('pointerdown', { button: 0, clientX: 24, clientY: 0, pointerId: 1 })
    await record.trigger('pointerup', { pointerId: 1 })
    expect(tag.attributes('aria-valuetext')).not.toBe('On record 43 millimeters above the sensor')
  })
})

describe('the satellite beside the record', () => {
  test('stays on the water while the record moves off it by half a pixel a millimeter', async () => {
    await asking('reduce')
    const { record, tag, widget } = shown()
    const start  = (): number => Number(record.attributes('d')!.match(/-?[\d.]+/gu)![1])
    const passes = (): (string | undefined)[] => widget.findAll('circle.stroke-raised').map(pass => pass.attributes('cy'))
    const [top, landed] = [start(), passes()]
    await tag.trigger('keydown', { key: 'Home' })
    expect([start() - top, passes()]).toStrictEqual([21.5, landed])
  })

  test('goes and comes back with its switch, the line beneath saying what the record alone shows', async () => {
    const { widget } = shown()
    const toggle     = widget.get('label')
    const input      = widget.get<HTMLInputElement>('[role=switch]')
    await input.trigger('click')
    const hidden = [input.element.checked, toggle.text(), widget.find('text.opacity-100').text()]
    await input.trigger('click')
    expect([hidden, toggle.text()]).toStrictEqual([[false, 'Bring in the satellite', 'The record alone looks right'], 'Hide the satellite'])
  })

  test('sets its name beneath the gauge’s on a phone', async () => {
    const resize     = resizing()
    const { widget } = shown()
    await resize(342)
    expect(widget.find('svg[role=group]').attributes('viewBox')).toBe('0 0 342 362')
  })
})

describe('the widget as the server renders it', () => {
  test('holds the wrong height to a fixed count of places and declared opacities', async () => {
    expect(await offScaleIn(WrongHeight)).toStrictEqual([])
  })
})
