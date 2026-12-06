// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as gauges           from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found            from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { PortlandPasses }    from '../../../../../docs/.vitepress/theme/components/findings/portland.tsx'
import { test }              from '../../../common/harness/mounting.ts'

/**
 * Portland's passes, oldest first.
 */
const PASSES = gauges.tracedOf(found.PORTLAND).passes
const KEPT   = PASSES.filter(trace => !trace.screened)

const DAY   = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC', year: 'numeric' })

/**
 * The group the arrow keys step the passes through.
 */
const groupOf = (widget: VueWrapper) => widget.get('[data-visual=portland-passes] [role=group][tabindex]')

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

  test('reads out the latest pass at the first left arrow and the one before it at the next', async () => {
    const widget = mount(PortlandPasses)
    expect(readoutOf(widget)).toContain('Drag along the tide')
    const group = groupOf(widget)
    await group.trigger('keydown', { key: 'ArrowLeft' })
    const day = (trace: found.Trace): string => DAY.format(Date.parse(trace.time))
    expect(readoutOf(widget)).toContain(day(PASSES.at(-1)!))
    await group.trigger('keydown', { key: 'ArrowLeft' })
    expect(readoutOf(widget)).toContain(day(PASSES.at(-2)!))
  })

  test('carries the window to the first pass at Home', async () => {
    const widget = mount(PortlandPasses)
    await groupOf(widget).trigger('keydown', { key: 'Home' })
    const month = MONTH.format(Date.parse(PASSES[0]!.time))
    expect(widget.get('svg[role=img]').text()).toContain(month)
  })

  test('folds a row for each pass shut as a table', () => {
    expect(mount(PortlandPasses).findAll('details tbody tr')).toHaveLength(PASSES.length)
  })
})
