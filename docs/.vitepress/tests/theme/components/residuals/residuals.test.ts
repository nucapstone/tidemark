// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as residuals                from '../../../../lib/shared/residuals/residuals.ts'
import { GaugeResiduals }            from '../../../../theme/components/residuals/residuals.ts'
import { optionsIn, pick, pickedIn } from '../../../common/harness/controls.ts'
import { test }                      from '../../../common/harness/mounting.ts'

describe('the residuals figure', () => {
  test('opens at ±1 m, one row for each gauge under the anchors and the targets', () => {
    const widget = mount(GaugeResiduals)
    expect(pickedIn(widget).text()).toBe('±1 m')
    expect(widget.findAll('.tm-residuals-section').map(section => section.text())).toStrictEqual(['Anchors', 'Targets'])
    expect(widget.findAll('.tm-residuals-row')).toHaveLength(residuals.GAUGES.length)
  })

  test('marks a gauge the lab rates other than high hollow, and an uncertain anchor\'s offset', () => {
    const widget = mount(GaugeResiduals)
    const scale  = residuals.scaleOf(residuals.OPENS)
    const shown  = residuals.GAUGES.filter(gauge => !scale.past(gauge.median))
    expect(widget.findAll('.tm-residuals-hollow')).toHaveLength(shown.filter(gauge => gauge.tier !== 'high').length)
    expect(widget.findAll('.tm-residuals-offset')).toHaveLength(residuals.GAUGES.filter(gauge => gauge.uncertain).length)
  })

  test('names an uncertain anchor\'s median, spread, passes, and offset to a screen reader', () => {
    const widget = mount(GaugeResiduals)
    const saco   = residuals.GAUGES.find(gauge => gauge.uncertain)!
    expect(widget.find(`[aria-label^="${saco.name}."]`).attributes('aria-label')).toContain(
      `NAVD 88 offset ±${residuals.spoken(saco.offset!)}.`)
  })

  test('sets the tier word beside a lower quality gauge', () => {
    const widget = mount(GaugeResiduals)
    const lower  = residuals.GAUGES.find(gauge => gauge.tier === 'lower')!
    expect(widget.find(`[aria-label^="${lower.name}."]`).findAll('.tm-residuals-label').map(label => label.text()))
      .toContain('lower quality')
  })

  test('draws an arrow for each median past the axis, and none once the axis reaches them all', async () => {
    const widget = mount(GaugeResiduals)
    const past   = residuals.GAUGES.filter(gauge => residuals.scaleOf('25').past(gauge.median)).length
    await pick(optionsIn(widget)[0]!)
    expect(widget.findAll('.tm-residuals-past')).toHaveLength(past)
    await pick(optionsIn(widget).at(-1)!)
    expect(widget.findAll('.tm-residuals-past')).toHaveLength(0)
  })
})
