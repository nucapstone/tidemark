// @vitest-environment happy-dom
import { mount }    from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick } from 'vue'

import * as climb         from '../../../../../docs/.vitepress/lib/shared/heights/climb.ts'
import { PassClimb }      from '../../../../../docs/.vitepress/theme/components/heights/climb.tsx'
import { PASS, STATION }  from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import * as gauges        from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found         from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import * as harness       from '../../../common/harness/mounting.ts'

const { test } = harness

/**
 * A still figure, as a reader who prefers reduced motion meets it, so the
 * zero and the heights land at once.
 */
async function still() {
  await harness.asking('reduce')
  return mount(PassClimb)
}

describe('the climb of a pass', () => {
  test('opens on the last beat, reading the pass’s height on NAVD 88 at 2010.0', async () => {
    const widget = await still()
    const trace  = gauges.traceAt(gauges.tracedOf(STATION.value), PASS.value)
    const rows   = widget.findAll('button[role=tab]')
    expect(rows.map(row => row.attributes('aria-selected'))).toStrictEqual(['false', 'false', 'false', 'true'])
    expect(rows[3]!.attributes('aria-controls')).toBe(widget.get('svg[role=img]').attributes('id'))
    expect(widget.get('svg[role=img]').attributes('aria-label')).toContain(`the sea reads ${climb.cm(found.standsOf(trace).heights[4])} on NAVD 88 at 2010.0`)
  })

  test('steps the drawing to the beat a row names, the zero gliding to its level', async () => {
    const widget = await still()
    await widget.findAll('button[role=tab]')[0]!.trigger('click')
    expect(widget.findAll('button[role=tab]')[0]!.attributes('aria-selected')).toBe('true')
    expect(widget.get('svg[role=img]').attributes('aria-label')).toContain('from ITRF2014’s ellipsoid')
    expect(widget.get('svg[role=img]').html()).toContain('Zero')
  })

  test('reads the pass again once the filter picks another gauge', async () => {
    const widget = await still()
    const opened = STATION.value
    const other  = gauges.TRACED.find(one => one.station !== opened)!
    STATION.value = other.station
    await nextTick()
    const trace = gauges.traceAt(other, PASS.value)
    expect(widget.get('svg[role=img]').attributes('aria-label')).toContain(climb.cm(found.standsOf(trace).heights[4]))
    STATION.value = opened
  })

  test('folds each gauge’s median steps beneath', async () => {
    const widget = await still()
    expect(widget.findAll('tbody tr')).toHaveLength(climb.USUAL.length)
  })
})

describe('the climb layout and keyboard stepping', () => {
  test('steps beats with vertical arrow keys and adapts labels across narrow widths', async () => {
    const resize = harness.resizing()
    const widget = mount(PassClimb, { attachTo: document.body })
    await resize(340)
    const rows = widget.findAll<HTMLButtonElement>('button[role=tab]')
    rows[0]!.element.focus()
    await rows[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(rows[1]!.attributes('aria-selected')).toBe('true')
    expect(widget.get('svg[role=img]').text()).not.toContain('Tide')
    expect(widget.get('svg[role=img]').text()).not.toContain('to scale above and below')
    await resize(500)
    expect(widget.get('svg[role=img]').text()).toContain('Tide')
    await resize(750)
    expect(widget.get('svg[role=img]').text()).toContain('Tide gauge')
    await resize(1200)
    expect(widget.findAll('button[role=tab]')).toHaveLength(4)
  })
})
