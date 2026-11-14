// @vitest-environment happy-dom
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect }                 from 'vitest'
import { nextTick }                         from 'vue'

import * as gauges       from '../../../../lib/shared/findings/gauges.ts'
import * as found        from '../../../../lib/shared/findings/traces.ts'
import { PassAcross }    from '../../../../theme/components/findings/crossing.tsx'
import { PageFilter }    from '../../../../theme/components/findings/filter.tsx'
import { GaugeGrouped }  from '../../../../theme/components/findings/gauge.tsx'
import { PASS, STATION } from '../../../../theme/components/findings/page.ts'
import { test }          from '../../../common/findings/page.ts'

/**
 * The place west to east of the gauge the page opens on, and of the first
 * gauge east of it lacking the pass the page opens on.
 */
const OPENED = gauges.TRACED.findIndex(one => one.station === found.OPENS_AT)
const LACKS  = OPENED + 1 + gauges.TRACED.slice(OPENED + 1)
  .findIndex(one => !one.passes.some(trace => found.keyOf(trace) === found.OPENS.key))

/**
 * Presses the arrow to the east on the filter's map once for each gauge
 * between the gauge the page opens on and the one lacking its pass.
 */
const eastward = (widget: DOMWrapper<HTMLElement>): Promise<void> => gauges.TRACED.slice(OPENED, LACKS).reduce(
  async (pressed: Promise<void>) => {
    await pressed
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowRight' })
  },
  Promise.resolve()
)

describe('the pass every figure follows', () => {
  test.override({ frame: 'clocked' })

  test('moves with a gauge lacking it, every figure and the address on one pass', async () => {
    const widget = mount(PageFilter, { attachTo: document.body })
    const across = mount(PassAcross)
    const gauged = mount(GaugeGrouped)
    await nextTick()
    await widget.get('[data-filter=key]').trigger('click')
    await flushPromises()
    await eastward(new DOMWrapper(document.body))
    await flushPromises()
    const trace    = gauges.tracedOf(STATION.value).passes.find(one => found.keyOf(one) === PASS.value)!
    const crossing = gauges.crossedOf(gauges.crossingOf(PASS.value), STATION.value)
    expect([STATION.value, PASS.value === found.OPENS.key]).toEqual([gauges.TRACED[LACKS]!.station, false])
    expect(gauged.findAll('.border-t').at(-1)!.text()).toContain(`${found.dayOf(trace)} · pass ${trace.pass}`)
    expect(across.get('[data-visual=crossing]').text())
      .toContain(`${found.dayOf(crossing)} · pass ${crossing.pass}`)
    expect(new URLSearchParams(location.search).get('pass')).toBe(PASS.value.replace('/', '-'))
  })
})
