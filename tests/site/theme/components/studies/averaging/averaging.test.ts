// @vitest-environment happy-dom
import { DOMWrapper, mount }    from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { PassAveraging }  from '../../../../../../docs/.vitepress/theme/components/studies/averaging/averaging.tsx'
import { resizing, test } from '../../../../common/harness/mounting.ts'
import { offScaleIn }     from '../../../../common/harness/served.ts'

/** How tall the offset's bracket stands in pixels, negative above the level, with every pass counted. */
const BRACKET = -42.879

/**
 * The averaging drawing on the page, beside its slider, the track the slider
 * runs along `wide` pixels from the left edge.
 */
function shown(wide = 400) {
  const widget = mount(PassAveraging, { attachTo: document.body })
  const slider = widget.find('[role=slider]')
  const track  = slider.element.parentElement!
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, wide, 92))
  track.setPointerCapture = () => {}
  return { slider, track: new DOMWrapper(track), widget }
}

/** The transforms of the scatter's band and of the offset's bracket, in the order the drawing sets them. */
const scaled = (widget: ReturnType<typeof mount>): string[] =>
  widget.findAll('g').map(group => group.attributes('style') ?? '').filter(style => style.includes('scaleY'))

describe('the passes averaged', () => {
  test('open on one pass, said in the singular', () => {
    const { slider, widget } = shown()
    expect([slider.attributes('aria-valuetext'), widget.find('svg[role=img]').attributes('aria-label'), widget.text()])
      .toStrictEqual(['1 pass', 'One gauge, 1 pass averaged', expect.stringContaining('Pass1')])
  })

  test('double with each step of the keys, lighting the ticks passed', async () => {
    const { slider, widget } = shown()
    await Promise.all(Array.from({ length: 4 }, () => slider.trigger('keydown', { key: 'ArrowRight' })))
    expect([slider.attributes('aria-valuetext'), widget.findAll('.bg-toronto-shown').length > 2]).toStrictEqual(['2 passes', true])
  })

  test('take every pass at the rail’s far end', async () => {
    const { slider, widget } = shown()
    await slider.trigger('keydown', { key: 'End' })
    expect(widget.find('svg[role=img]').attributes('aria-label')).toMatch(/^One gauge, \d+ passes averaged$/u)
  })

  test('follow a drag straight from the pointer, and settle onto the count once it lifts', async () => {
    const { slider, track } = shown()
    await track.trigger('pointerdown', { button: 0, clientX: 300, pointerId: 1 })
    const dragged = [slider.classes('scale-110'), slider.attributes('style')]
    await track.trigger('pointermove', { clientX: 200, pointerId: 1 })
    await track.trigger('pointerup', { pointerId: 1 })
    expect([dragged, slider.classes('scale-110')]).toStrictEqual([[true, expect.stringContaining('transition-property: box-shadow, scale')], false])
  })

  test('keep the chip inside the rail at either end', async () => {
    const { slider, widget } = shown()
    const start = widget.find('.w-104').attributes('style')
    await slider.trigger('keydown', { key: 'End' })
    expect([start, widget.find('.w-104').attributes('style')]).toStrictEqual(['left: 52px;', 'left: 548px;'])
  })
})

describe('the scatter and the offset as the passes count', () => {
  test('the scatter narrows to half its share at 4 passes', async () => {
    const { slider, widget } = shown()
    await Promise.all(Array.from({ length: 8 }, () => slider.trigger('keydown', { key: 'ArrowRight' })))
    expect([slider.attributes('aria-valuetext'), scaled(widget)[0]]).toStrictEqual(['4 passes', expect.stringContaining('scaleY(0.5)')])
  })

  test('the scatter’s band closes to no width in a column too narrow to draw it', async () => {
    const resize = resizing()
    const { widget } = shown()
    await resize(96)
    expect(widget.find('rect').attributes('width')).toBe('0')
  })

  test('the offset’s bracket stays on the gauge’s level at every count, about the 40 pixels of the offset once every pass is in', async () => {
    const { slider, widget } = shown()
    const foot = (): string => scaled(widget)[1]!.match(/translate\([^)]+\)/u)![0]
    const one  = foot()
    await slider.trigger('keydown', { key: 'End' })
    const tall = Number(scaled(widget)[1]!.match(/scaleY\((?<size>[^)]+)\)/u)!.groups!.size) * 100
    expect(foot()).toBe(one)
    expect(tall).toBeCloseTo(BRACKET, 3)
  })
})

describe('the widget as the server renders it', () => {
  test('holds the averaging of passes to a fixed count of places and declared opacities', async () => {
    expect(await offScaleIn(PassAveraging)).toStrictEqual([])
  })
})
