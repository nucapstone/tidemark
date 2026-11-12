// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as gauges       from '../../../../lib/shared/findings/gauges.ts'
import * as found        from '../../../../lib/shared/findings/traces.ts'
import { PASS, STATION } from '../../../../theme/components/findings/page.ts'
import { PassTelescope } from '../../../../theme/components/findings/pass.tsx'
import { test }          from '../../../common/findings/page.ts'

/**
 * Reads the lines of the readout over the figure, the residual first.
 */
const readoutOf = (widget: VueWrapper): string[] =>
  widget.findAll('[data-visual=pass] > div:first-child span.whitespace-nowrap').map(line => line.text())

/**
 * Reads the names of the steps down the telescope's panels.
 */
const stepsOf = (widget: VueWrapper): string[] =>
  widget.findAll('svg[aria-label^="From the ellipsoid"] text.caps').map(step => step.text())

describe('where one pass’s number comes from', () => {
  test('reads out the residual, the gauge, and the day and pass on lines of their own', () => {
    const trace = gauges.traceAt(gauges.tracedOf(found.OPENS_AT), found.OPENS.key)
    expect(readoutOf(mount(PassTelescope))).toStrictEqual([
      found.centimeters(trace.residual, { signed: true }),
      found.namedOf(found.OPENS_AT),
      `${trace.time.slice(0, 10)}, pass ${trace.pass}`
    ])
  })

  test('traces the pass in three panels, from the ellipsoid to the gauge', () => {
    expect(stepsOf(mount(PassTelescope)))
      .toStrictEqual(['Ellipsoid', 'Frame', 'Geoid out', 'Medians', 'Land', 'SWOT', 'Gauge'])
  })

  test('moves the readout to the gauge and the pass the page picks', async () => {
    const widget = mount(PassTelescope)
    const one    = gauges.TRACED.find(each => each.station !== found.OPENS_AT)!
    const trace  = one.passes.at(-1)!
    STATION.value = one.station
    PASS.value    = found.keyOf(trace)
    await widget.vm.$nextTick()
    expect(readoutOf(widget).slice(0, 2))
      .toStrictEqual([found.centimeters(trace.residual, { signed: true }), one.name])
    expect(widget.findAll('details tbody tr')).toHaveLength(one.passes.length)
  })
})
