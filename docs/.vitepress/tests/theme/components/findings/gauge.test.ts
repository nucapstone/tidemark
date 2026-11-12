// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as gauges         from '../../../../lib/shared/findings/gauges.ts'
import * as found          from '../../../../lib/shared/findings/traces.ts'
import { GaugeGrouped }    from '../../../../theme/components/findings/gauge.tsx'
import { PASS, STATION }   from '../../../../theme/components/findings/page.ts'
import { optionsIn, pick } from '../../../common/harness/controls.ts'
import { test }            from '../../../common/findings/page.ts'

/**
 * Reads the number the figure leads with.
 */
const ledBy = (widget: VueWrapper): string => widget.find('[data-visual=gauge] .font-title').text()

/**
 * Reads the line naming how many passes the number leads with.
 */
const keptIn = (widget: VueWrapper): string => widget.find('[data-visual=gauge] p').text()

/**
 * Reads each group chip's name, beside whether it keeps its passes.
 */
const chipsOf = (widget: VueWrapper): [string, string][] =>
  widget.findAll('button[aria-pressed]')
    .map(chip => [chip.findAll('span')[1]!.text(), chip.attributes('aria-pressed')!])

/**
 * The passes at the gauge the page opens on.
 */
const OPENED = gauges.tracedOf(found.OPENS_AT)

describe('one gauge pass by pass', () => {
  test('leads with the median of every pass at the gauge the page picks, '
     + 'each pass on all three charts', () => {
    const widget = mount(GaugeGrouped)
    expect(ledBy(widget)).toBe(found.centimeters(found.offsetOf(OPENED.passes), { signed: true }))
    expect(widget.findAll('svg[role=group] g[aria-label]')).toHaveLength(OPENED.passes.length * 4)
    expect(widget.findAll('details tbody tr')).toHaveLength(OPENED.passes.length)
  })

  test('moves to the gauge the page picks', async () => {
    const widget = mount(GaugeGrouped)
    const other  = gauges.TRACED.find(one => one.station !== found.OPENS_AT)!
    STATION.value = other.station
    await widget.vm.$nextTick()
    expect(widget.findAll('details tbody tr')).toHaveLength(other.passes.length)
  })

  test.for([
    ['way', ['North', 'South']],
    ['year', [...new Set(OPENED.passes.map(trace => trace.time.slice(0, 4)))].toSorted()]
  ] as const)('groups the passes by %s, one chip per group, every group kept', async ([key, names]) => {
    const widget = mount(GaugeGrouped)
    await pick(optionsIn(widget)[['none', 'year', 'way'].indexOf(key)]!)
    expect(chipsOf(widget)).toStrictEqual(names.map(name => [name, 'true']))
  })

  test('drops a group from the passes the median reads and keeps it again on a second press', async () => {
    const widget = mount(GaugeGrouped)
    await pick(optionsIn(widget)[2]!)
    const north  = OPENED.passes.filter(trace => trace.northbound)
    await widget.findAll('button[aria-pressed]')[1]!.trigger('click')
    expect([keptIn(widget), chipsOf(widget)[1]]).toStrictEqual([
      expect.stringContaining(`Median of ${north.length} of ${OPENED.passes.length} passes`),
      ['South', 'false']
    ])
    await widget.findAll('button[aria-pressed]')[1]!.trigger('click')
    expect(keptIn(widget)).toContain(`Median of ${OPENED.passes.length} passes,`)
  })

})

describe('one gauge’s picked pass', () => {
  test('picks the pass a reader presses, naming it at the pile’s foot', async () => {
    const widget = mount(GaugeGrouped)
    const trace  = OPENED.passes[0]!
    await widget.find(`g[aria-label^="${found.passNamed(trace)}"]`).trigger('click')
    expect(PASS.value).toBe(found.keyOf(trace))
    expect(widget.findAll('.border-t').at(-1)!.text()).toContain(`pass ${trace.pass}`)
  })

  test('names the pass the page picks at the pile’s foot', async () => {
    const widget = mount(GaugeGrouped)
    const trace  = OPENED.passes.at(-1)!
    PASS.value = found.keyOf(trace)
    await widget.vm.$nextTick()
    expect(widget.findAll('.border-t').at(-1)!.text())
      .toContain(`${found.dayOf(trace)} · pass ${trace.pass}`)
  })
})
