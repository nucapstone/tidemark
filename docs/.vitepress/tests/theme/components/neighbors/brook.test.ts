// @vitest-environment happy-dom
import { type DOMWrapper, mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as found                   from '../../../../lib/shared/findings/traces.ts'
import { HOURLY, HOURS, crossedAt } from '../../../../lib/shared/neighbors/neighbors.ts'
import { BrookAgainstHarbor }       from '../../../../theme/components/neighbors/brook.tsx'
import { cm }                       from '../../../../theme/components/neighbors/parts.tsx'
import { PASS, STATION }            from '../../../../theme/shared/picks.ts'
import { mounted, test }            from '../../../common/findings/page.ts'
import { resizing }                 from '../../../common/harness/mounting.ts'

/**
 * Where each circle of `circles` sits in the drawing, across and down.
 */
const pointsOf = (circles: readonly DOMWrapper<Element>[]): (readonly [number, number])[] =>
  circles.map(circle => [Number(circle.attributes('cx')), Number(circle.attributes('cy'))] as const)

/**
 * The line along one axis of the drawing through the dots of the lowest and
 * the highest of `levels`, which maps a level to where it sits on that axis.
 */
const fitOf = (dots: readonly (readonly [number, number])[], axis: 0 | 1, levels: readonly number[]): (value: number) => number => {
  const [low, high] = [levels.indexOf(Math.min(...levels)), levels.indexOf(Math.max(...levels))]
  const [from, to]  = [dots[low]![axis], dots[high]![axis]]
  return value => from + (value - levels[low]!) * (to - from) / (levels[high]! - levels[low]!)
}

/**
 * The farthest any drawn coordinate of `pairs` sits from the one its fit gives.
 */
const farthest = (pairs: readonly (readonly number[])[]): number => Math.max(...pairs.map(([drawn, fitted]) => Math.abs(drawn! - fitted!)))

describe('the brook against the harbor', () => {
  test('draws a point for every hour and a mark for every kept pass in an hour both levels hold', () => {
    const widget = mount(BrookAgainstHarbor)
    expect(widget.findAll('[data-part=hours] circle')).toHaveLength(HOURS[HOURLY]!.length)
    expect(widget.findAll('[data-part=pass]')).toHaveLength(crossedAt(HOURLY).length)
  })

  test('names the day, the two heights, and the residual of the pass a press holds, and lets it go on a second press', async () => {
    const widget = mount(BrookAgainstHarbor)
    const pass   = widget.findAll('[data-part=pass]')[0]!
    const { trace } = crossedAt(HOURLY)[0]!
    await pass.trigger('keydown', { key: ' ' })
    expect(widget.text()).toContain(`${trace.time.slice(0, 10)} · SWOT ${cm(trace.height)}`)
    expect(widget.text()).toContain(cm(trace.residual))
    await pass.trigger('click')
    expect(widget.text()).toContain('Press a pass')
  })

  test('sets every hour and every pass inside the drawing', () => {
    const drawing = mount(BrookAgainstHarbor).find('svg[role=group]')
    const [, , across, down] = drawing.attributes('viewBox')!.split(' ').map(Number)
    const circles = drawing.findAll('circle')
    const xs      = circles.map(point => Number(point.attributes('cx')))
    const ys      = circles.map(point => Number(point.attributes('cy')))
    expect(Math.min(...xs, ...ys)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...xs)).toBeLessThanOrEqual(across!)
    expect(Math.max(...ys)).toBeLessThanOrEqual(down!)
  })

  test('sets every hour at the harbor’s level across and the brook’s up, and every pass at the harbor across and the brook and SWOT up, on one pair of axes', () => {
    const drawing = mount(BrookAgainstHarbor).find('svg[role=group]')
    const hours   = HOURS[HOURLY]!
    const dots    = pointsOf(drawing.findAll('[data-part=hours] circle'))
    const passes  = drawing.findAll('[data-part=pass]').map(pass => pointsOf(pass.findAll('circle')))
    const x       = fitOf(dots, 0, hours.map(hour => hour.neighbor))
    const y       = fitOf(dots, 1, hours.map(hour => hour.level))
    expect(farthest(hours.flatMap((hour, at) => [[dots[at]![0], x(hour.neighbor)], [dots[at]![1], y(hour.level)]]))).toBeLessThan(0.5)
    expect(farthest(crossedAt(HOURLY).flatMap(({ harbor, trace }, at) => {
      const [brook, swot] = passes[at]!
      return [[brook![0], x(harbor)], [brook![1], y(trace.level)], [swot![0], x(harbor)], [swot![1], y(trace.height)]]
    }))).toBeLessThan(0.5)
  })

  test('folds every pass it marks shut as a table', () => {
    expect(mount(BrookAgainstHarbor).findAll('details tbody tr')).toHaveLength(crossedAt(HOURLY).length)
  })
})

describe('the band each pass of the brook takes', () => {
  test.for([358, 688])('gives every pass in a column %i wide a band of its own, none overlapping another', async width => {
    const resize = resizing()
    const widget = mount(BrookAgainstHarbor)
    await resize(width)
    const bands  = widget.findAll('[data-part=pass] [data-part=hit]').map(hit => {
      const [from, , to] = hit.attributes('d')!.match(/-?[\d.]+/gu)!.map(Number)
      return [from!, to!] as const
    }).toSorted(([one], [other]) => one - other)
    expect(bands).toHaveLength(crossedAt(HOURLY).length)
    expect(Math.min(...bands.map(([from, to]) => to - from))).toBeGreaterThan(0)
    expect(bands.slice(1).filter(([from], at) => !(from >= bands[at]![1]))).toStrictEqual([])
  })

  test('names the day and the residual of the pass a press holds in a phone’s column, in words short enough to fit', async () => {
    const resize = resizing()
    const widget = mount(BrookAgainstHarbor)
    await resize(342)
    const { trace } = crossedAt(HOURLY)[0]!
    await widget.findAll('[data-part=pass]')[0]!.trigger('click')
    expect(widget.text()).toContain(`${trace.time.slice(0, 10)} · SWOT less gauge`)
  })
})

describe('the brook in a narrow column', () => {
  test('names the day and SWOT less the gauge alone for the pass a press holds', async () => {
    const resize = resizing()
    const widget = mount(BrookAgainstHarbor)
    await resize(358)
    await widget.findAll('[data-part=pass]')[0]!.trigger('click')
    expect(widget.text()).toContain(`${crossedAt(HOURLY)[0]!.trace.time.slice(0, 10)} · SWOT less gauge`)
  })
})

describe('the pass a press on the brook picks', () => {
  test('picks the brook’s gauge beside a pass the page’s gauge never crossed, so the filter’s key names that pass', async () => {
    const page    = await mounted()
    const widget  = mount(BrookAgainstHarbor, { attachTo: document.body })
    const crossed = new Set(found.tracesAt(STATION.value).map(found.keyOf))
    const { trace } = crossedAt(HOURLY).find(one => !crossed.has(found.keyOf(one.trace)))!
    await widget.get(`[data-part=pass][data-pass="${found.keyOf(trace)}"]`).trigger('click')
    expect([STATION.value, PASS.value, page.get('[data-filter=key]').attributes('aria-label')])
      .toStrictEqual([HOURLY, found.keyOf(trace), expect.stringContaining(`now ${found.passNamed(trace)}`)])
  })
})
