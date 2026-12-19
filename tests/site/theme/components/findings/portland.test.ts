// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'

import { figure }            from '../../../../../docs/.vitepress/lib/shared/common/lengths.ts'
import * as gauges           from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import { HOURLY, HOURLY_KNOWN, bandedHours } from '../../../../../docs/.vitepress/lib/shared/findings/hourly.ts'
import * as found            from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { PortlandPasses }    from '../../../../../docs/.vitepress/theme/components/findings/portland.tsx'
import { frameOf } from '../../../../../docs/.vitepress/theme/components/findings/portlandframe.ts'
import { resizing, test }    from '../../../common/harness/mounting.ts'

/**
 * Portland's passes, oldest first.
 */
const PASSES = gauges.tracedOf(found.PORTLAND).passes
const KEPT   = PASSES.filter(trace => !trace.screened)

const DAY   = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC', year: 'numeric' })

const day = (trace: found.Trace): string => DAY.format(Date.parse(trace.time))

/**
 * The group the arrow keys step the passes through.
 */
const groupOf = (widget: VueWrapper) => widget.get('[data-visual=portland-passes] [role=slider][tabindex]')

/**
 * The words the figure reads the pass reached out in.
 */
const readoutOf = (widget: VueWrapper): string => widget.get('[aria-live=polite]').text()

describe('Portland\'s passes', () => {
  test('leads with the offset of the kept passes and the spread about it', () => {
    const widget = mount(PortlandPasses)
    const lead   = widget.get('[data-visual=portland-passes] [data-readout]')
    const { mad, median } = found.spreadOf(found.keptOf(PASSES))
    expect(lead.get('.font-title').text()).toBe(found.centimeters(median, { signed: true }))
    expect(lead.text()).toContain(`median of ${KEPT.length} kept passes`)
    expect(lead.text()).toContain(`±${found.centimeters(mad)}`)
  })

  test('opens a window of the latest passes beneath the tide', () => {
    const [, opened, whole] = /(\d+) of (\d+) passes/u.exec(mount(PortlandPasses).text())!
    expect(Number(whole)).toBe(PASSES.length)
    expect(Number(opened)).toBeGreaterThan(0)
    expect(Number(opened)).toBeLessThanOrEqual(PASSES.length)
  })

  test('draws NOAA\'s hourly levels between the passes as one closed band', () => {
    const bands = mount(PortlandPasses).findAll('svg path.fill-celadon-shown')
    expect(bands).toHaveLength(1)
    expect(bands[0]!.attributes('d')).toMatch(/^M[^M]+Z$/u)
  })

  test('bins the hourly levels so the lowest and highest reach the band\'s ends', () => {
    const levels = HOURLY_KNOWN
    const bins   = bandedHours(HOURLY.first, HOURLY.first + HOURLY.low.length * HOURLY.every * 36e5, 100).filter(bin => bin !== undefined)
    expect(Math.min(...bins.map(bin => bin[0]))).toBe(Math.min(...levels))
    expect(Math.max(...bins.map(bin => bin[1]))).toBe(Math.max(...levels))
  })

  test('folds a row for each pass shut as a table', () => {
    expect(mount(PortlandPasses).findAll('details tbody tr')).toHaveLength(PASSES.length)
  })
})

describe('Portland\'s passes by keyboard', () => {
  test('reads out the latest pass at the first left arrow and the one before it at the next', async () => {
    const widget = mount(PortlandPasses)
    expect(readoutOf(widget)).toContain('Drag along the tide')
    const group = groupOf(widget)
    await group.trigger('keydown', { key: 'ArrowLeft' })
    expect(readoutOf(widget)).toContain(day(PASSES.at(-1)!))
    await group.trigger('keydown', { key: 'ArrowLeft' })
    expect(readoutOf(widget)).toContain(day(PASSES.at(-2)!))
  })

  test('leaves a modified arrow to the browser', async () => {
    const widget = mount(PortlandPasses)
    await groupOf(widget).trigger('keydown', { altKey: true, key: 'ArrowLeft' })
    expect(readoutOf(widget)).toContain('Drag along the tide')
  })

  test('carries the window to the first pass at Home', async () => {
    const widget = mount(PortlandPasses)
    await groupOf(widget).trigger('keydown', { key: 'Home' })
    const month = MONTH.format(Date.parse(PASSES[0]!.time))
    expect(widget.get('svg[role=img]').text()).toContain(month)
  })

  test.for([
    ['Home', 0],
    ['End', PASSES.length - 1]
  ] as const)('reads out the pass at the %s key', async ([key, index]) => {
    const widget = mount(PortlandPasses)
    await groupOf(widget).trigger('keydown', { key })
    expect(readoutOf(widget)).toContain(day(PASSES[index]!))
  })
})

describe('Portland\'s passes, read out', () => {
  test('reads out a kept pass by NOAA’s level and its residual, and a screened pass as set aside', async () => {
    const widget = mount(PortlandPasses)
    const group  = groupOf(widget)
    const last   = PASSES.at(-1)!
    await group.trigger('keydown', { key: 'End' })
    expect(readoutOf(widget)).toContain(`NOAA at ${figure(last.level / 100, { places: 2, signed: true })} m`)
    expect(readoutOf(widget)).toContain(`SWOT ${found.centimeters(last.residual, { signed: true })} from it`)
    const screened = PASSES.findLastIndex(trace => trace.screened)
    await Promise.all(Array.from({ length: PASSES.length - 1 - screened }, () => group.trigger('keydown', { key: 'ArrowLeft' })))
    expect(readoutOf(widget)).toContain(`${day(PASSES[screened]!)}: NOAA at`)
    expect(readoutOf(widget)).toContain('a pass the screen sets aside')
  })

  test('steps a whole window of passes at Page Down', async () => {
    const widget     = mount(PortlandPasses)
    const [, opened] = /(\d+) of \d+ passes/u.exec(widget.text())!
    await groupOf(widget).trigger('keydown', { key: 'Home' })
    await groupOf(widget).trigger('keydown', { key: 'PageDown' })
    expect(readoutOf(widget)).toContain(day(PASSES[Number(opened)]!))
  })
})

/**
 * Lays the drawing of `widget` out at the size its view box names, and
 * returns the group a pointer moves over, with a pointer capture it holds.
 */
const laid = (widget: VueWrapper, captured = false) => {
  const group   = groupOf(widget)
  const drawing = widget.get('svg[role=img]').element
  const [, , width, height] = drawing.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number]
  vi.spyOn(drawing, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height, width, x: 0, y: 0 }))
  Object.defineProperty(drawing, 'viewBox', { configurable: true, value: { baseVal: { height, width } } })
  Object.assign(group.element, { hasPointerCapture: () => captured, setPointerCapture: () => {} })
  return { frame: frameOf(width, null), group }
}

describe('Portland\'s passes by pointer', () => {
  test('carries the window to the first pass where a press lands at the tide\'s left edge, and on with the drag', async () => {
    const widget = mount(PortlandPasses)
    const { frame, group } = laid(widget, true)
    await group.trigger('pointerdown', { clientX: frame.left, clientY: 10, pointerId: 1 })
    expect(widget.get('svg[role=img]').text()).toContain(MONTH.format(Date.parse(PASSES[0]!.time)))
    await group.trigger('pointermove', { clientX: frame.right, clientY: 10, pointerId: 1 })
    expect(widget.get('svg[role=img]').text()).toContain(MONTH.format(Date.parse(PASSES.at(-1)!.time)))
  })

  test('leaves a press below the tide alone', async () => {
    const widget = mount(PortlandPasses)
    const { frame, group } = laid(widget)
    const before = widget.get('svg[role=img]').text()
    await group.trigger('pointerdown', { clientX: frame.left, clientY: frame.lensB, pointerId: 1 })
    expect(widget.get('svg[role=img]').text()).toBe(before)
  })

  test('reads out the pass a pointer rests on in the loupe, and none once it leaves', async () => {
    const widget = mount(PortlandPasses)
    const { frame, group } = laid(widget)
    await group.trigger('pointermove', { clientX: frame.lensX(0), clientY: frame.lensT + 10, pointerId: 1 })
    expect(readoutOf(widget)).toContain(day(PASSES[frame.first]!))
    await group.trigger('pointermove', { clientX: frame.lensX(0), clientY: 10, pointerId: 1 })
    expect(readoutOf(widget)).toContain('Drag along the tide')
    await group.trigger('pointermove', { clientX: frame.lensX(0), clientY: frame.lensT + 10, pointerId: 1 })
    await group.trigger('pointerleave')
    expect(readoutOf(widget)).toContain('Drag along the tide')
  })

  test('lets go of the pass the keyboard stands on once the group loses focus', async () => {
    const widget = mount(PortlandPasses)
    await groupOf(widget).trigger('keydown', { key: 'ArrowLeft' })
    expect(readoutOf(widget)).toContain(day(PASSES.at(-1)!))
    await groupOf(widget).trigger('blur')
    expect(readoutOf(widget)).toContain('Drag along the tide')
  })
})

describe('Portland\'s passes across widths', () => {
  test.for([
    [380, 8],
    [700, 14],
    [1300, 22]
  ] as const)('opens at most the passes a column %i wide holds', async ([width, most]) => {
    const resize = resizing()
    const widget = mount(PortlandPasses)
    await resize(width)
    const [, opened] = /(\d+) of \d+ passes/u.exec(widget.text())!
    expect(Number(opened)).toBe(Math.min(most, PASSES.length))
  })
})
