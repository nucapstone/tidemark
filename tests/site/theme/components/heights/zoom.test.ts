// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi }                  from 'vitest'

import * as pass                             from '../../../../../docs/.vitepress/lib/shared/heights/pass.ts'
import { type Frame, framed }                from '../../../../../docs/.vitepress/theme/components/heights/frame.ts'
import { PassHeights }                       from '../../../../../docs/.vitepress/theme/components/heights/heights.tsx'
import { COAST }                             from '../../../../../docs/.vitepress/theme/components/heights/places.ts'
import { GAUGES, type Reading }              from '../../../../../docs/.vitepress/theme/components/heights/reading.ts'
import { offDrawing }                        from '../../../../../docs/.vitepress/theme/components/heights/zoom.ts'
import { asking, test }                      from '../../../common/harness/mounting.ts'
import { meters, readOf, reducing, stepped } from '../../../common/heights/reading.ts'

/**
 * Plays every zoom as the crossfade a reader preferring reduced motion
 * meets, recording no motion, since happy-dom runs no animation.
 */
async function still(): Promise<void> {
  await asking('reduce')
  vi.spyOn(Element.prototype, 'animate').mockImplementation(() => ({ cancel: () => {}, playState: 'finished' }) as unknown as Animation)
}

/**
 * Whether the drawing stands zoomed in over the map.
 */
const opened = (widget: VueWrapper): boolean => widget.get('[role=group][aria-label^="The pass at"]').attributes('data-open') === ''

/**
 * Presses the pin of the gauge keyed `key` with the keys, as Enter does.
 */
async function pressing(widget: VueWrapper, key: string): Promise<void> {
  const title = COAST.find(one => one.key === key)!.title
  await widget.get(`button[aria-label="${title}, open its pass"]`).trigger('click', { detail: 0 })
  await vi.dynamicImportSettled()
  await flushPromises()
}

describe('the coast’s map', () => {
  test('offers a pin for each gauge the page holds a pass at, west to east', () => {
    expect(new Set(COAST.map(one => one.key))).toStrictEqual(GAUGES)
  })

  test('opens on the map, zooms into the held gauge’s drawing on a press, and back out on the arrow', async () => {
    await still()
    const widget = mount(PassHeights)
    expect(opened(widget)).toBe(false)
    await pressing(widget, pass.PASS.station)
    expect(opened(widget)).toBe(true)
    await widget.get('button[aria-label="Back to the map"]').trigger('click')
    expect(opened(widget)).toBe(false)
  })

  test('reads another gauge’s pass on a press and opens it on that pass’s own defaults', async () => {
    await still()
    const widget = mount(PassHeights)
    const other  = COAST.find(one => one.key !== pass.PASS.station)!
    const gauged = new pass.Gauged((await import(`../../../../../docs/.vitepress/lib/rendered/pass-${other.key}.json`) as { default: pass.Document }).default)
    await stepped(widget, 'Radius', 'Home')
    await pressing(widget, other.key)
    await reducing()
    expect(opened(widget)).toBe(true)
    expect(widget.get('[role=group][aria-label^="The pass at"]').attributes('aria-label')).toBe(`The pass at ${other.title}`)
    expect(widget.text()).not.toContain(`Pass ${pass.PASS.number} · Cycle ${pass.PASS.cycle}`)
    expect(readOf(widget)[0]).toBe(meters(gauged.reductionOf(gauged.defaults).height))
  })

  test('zooms back out on Escape', async () => {
    await still()
    const widget = mount(PassHeights)
    await pressing(widget, pass.PASS.station)
    await widget.get('[role=group][aria-label^="The pass at"]').trigger('keydown', { key: 'Escape' })
    expect(opened(widget)).toBe(false)
  })

})

describe('a press on the zoomed frame', () => {
  const reach = { reach: 30, size: 5 }
  const laid  = framed(768, 1, reach)
  const box   = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 768 }) } as HTMLElement
  const fell  = (x: number, y: number): boolean =>
    offDrawing(box, { reach: { value: reach } } as Reading, new MouseEvent('click', { clientX: x, clientY: y }))

  test.for([
    { at: 'the disc', off: false, point: (frame: Frame) => [frame.cx, frame.cy] },
    { at: 'the bins', off: false, point: (frame: Frame) => [(frame.left + frame.right) / 2, frame.read[1] + 1] },
    { at: 'the rows of the uncertainties', off: false, point: (frame: Frame) => [1, frame.rows + 1] },
    { at: 'the corner above the bins', off: true, point: (frame: Frame) => [frame.width - 1, 1] }
  ])('lands off the drawing on $at: $off', ({ off, point }) => {
    const [x, y] = point(laid)
    expect(fell(x!, y!)).toBe(off)
  })
})
