// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as residuals                from '../../../../lib/shared/residuals/residuals.ts'
import { GaugeResiduals }            from '../../../../theme/components/residuals/residuals.tsx'
import { optionsIn, pick, pickedIn } from '../../../common/harness/controls.ts'
import { resizing, test }            from '../../../common/harness/mounting.ts'

describe('the residuals figure', () => {
  test('opens at ±1 m, one row for each gauge under the anchors and the targets', () => {
    const widget = mount(GaugeResiduals)
    expect(pickedIn(widget).text()).toBe('±1 m')
    expect(widget.findAll('[data-part=section]').map(section => section.text())).toStrictEqual(['Anchors', 'Targets'])
    expect(widget.findAll('[data-part=row]')).toHaveLength(residuals.GAUGES.length)
  })

  test('marks a gauge the lab rates other than high hollow, and an uncertain anchor\'s offset', () => {
    const widget = mount(GaugeResiduals)
    const scale  = residuals.scaleOf(residuals.OPENS)
    const shown  = residuals.GAUGES.filter(gauge => !scale.past(gauge.median))
    expect(widget.findAll('[data-part=hollow]')).toHaveLength(shown.filter(gauge => gauge.tier !== 'high').length)
    expect(widget.findAll('[data-part=offset]')).toHaveLength(residuals.GAUGES.filter(gauge => gauge.uncertain).length)
  })

  test('names an uncertain anchor\'s median, spread, passes, and offset to a screen reader', () => {
    const widget = mount(GaugeResiduals)
    const saco   = residuals.GAUGES.find(gauge => gauge.uncertain)!
    expect(widget.find(`[aria-label^="${residuals.namedOf(saco)}."]`).attributes('aria-label')).toContain(
      `NAVD 88 offset ±${residuals.spoken(saco.offset!)}.`)
  })

  test('sets the tier word beside a lower quality gauge', () => {
    const widget = mount(GaugeResiduals)
    const lower  = residuals.GAUGES.find(gauge => gauge.tier === 'lower')!
    expect(widget.find(`[aria-label^="${residuals.namedOf(lower)}."]`).findAll('[data-part=label]').map(label => label.text()))
      .toContain('lower quality')
  })

  test('draws an arrow for each median and each offset\'s end past the axis, and none once the axis reaches them all', async () => {
    const widget = mount(GaugeResiduals)
    const scale  = residuals.scaleOf('25')
    await pick(optionsIn(widget)[0]!)
    expect(widget.findAll('[data-part=past]'))
      .toHaveLength(residuals.GAUGES.filter(gauge => scale.past(gauge.median)).length
        + residuals.GAUGES.flatMap(gauge => residuals.cutsOf(gauge, scale)).length)
    await pick(optionsIn(widget).at(-1)!)
    expect(widget.findAll('[data-part=past]')).toHaveLength(0)
  })
})

describe('the residuals figure\'s table and key', () => {
  test('folds every gauge\'s numbers shut beneath the figure as a table', () => {
    const widget = mount(GaugeResiduals)
    expect(widget.find('details summary').text()).toBe('Every value as a table')
    expect(widget.findAll('details tbody tr').map(row => row.find('td').text()))
      .toStrictEqual(residuals.sectionsOf().flatMap(section => section.gauges).map(gauge => residuals.namedOf(gauge)))
  })

  test('names each of the figure\'s marks in its key', () => {
    const widget = mount(GaugeResiduals)
    expect(widget.find('[aria-label="What each mark stands for"]').findAll('[role=listitem]').map(mark => mark.text()))
      .toStrictEqual(['Median, rated high', 'Median, lower quality or pending', 'Median absolute deviation', 'NAVD 88 offset', 'Past the axis'])
  })
})

describe('the residuals figure on a phone', () => {
  test('sets each name above its plot on a phone', async () => {
    const resize = resizing()
    const widget = mount(GaugeResiduals, { attachTo: document.body })
    await resize(342)
    expect(widget.find('svg[role=list]').attributes('viewBox')).toMatch(new RegExp(`^0 0 ${residuals.TUNINGS.narrow.width} `, 'u'))
    expect(widget.findAll('[data-part=row]')).toHaveLength(residuals.GAUGES.length)
  })
})
