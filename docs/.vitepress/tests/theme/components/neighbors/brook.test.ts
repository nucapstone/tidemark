// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { HOURLY, HOURS, crossedAt } from '../../../../lib/shared/neighbors/neighbors.ts'
import { BrookAgainstHarbor }       from '../../../../theme/components/neighbors/brook.tsx'
import { cm }                       from '../../../../theme/components/neighbors/parts.tsx'
import { test }                     from '../../../common/harness/mounting.ts'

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

  test('folds every pass it marks shut as a table', () => {
    expect(mount(BrookAgainstHarbor).findAll('details tbody tr')).toHaveLength(crossedAt(HOURLY).length)
  })
})
