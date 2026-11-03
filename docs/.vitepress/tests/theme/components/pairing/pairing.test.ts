// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as pairing                  from '../../../../lib/shared/pairing/pairing.ts'
import { PairingWindow }             from '../../../../theme/components/pairing/pairing.ts'
import { optionsIn, pick, pickedIn } from '../../../common/harness/controls.ts'
import { test }                      from '../../../common/harness/mounting.ts'

describe('the pairing drawing', () => {
  test('opens on the usual cadence, one point for each reading, the pass paired', () => {
    const widget = mount(PairingWindow)
    expect(pickedIn(widget).text()).toBe('Every 6 min')
    expect(widget.findAll('.tm-pairing-reading')).toHaveLength(pairing.readingsOf('regular').length)
    expect(widget.findAll('.tm-pairing-residual')).toHaveLength(1)
    expect(widget.find('.tm-pairing-said').text()).toBe('6 min apart, within 30, so the pass pairs')
  })

  test('still pairs the pass with readings the window apart', async () => {
    const widget = mount(PairingWindow)
    await pick(optionsIn(widget)[1]!)
    expect(widget.findAll('.tm-pairing-residual')).toHaveLength(1)
    expect(widget.findAll('.tm-pairing-gap')).toHaveLength(0)
  })

  test('pairs the pass with no level across an outage, the gap dashed', async () => {
    const widget = mount(PairingWindow)
    await pick(optionsIn(widget).at(-1)!)
    expect(widget.findAll('.tm-pairing-residual')).toHaveLength(0)
    expect(widget.findAll('.tm-pairing-gap').length).toBeGreaterThan(0)
    expect(widget.findAll('.tm-pairing-missing').map(words => words.text())).toContain('no level, so no residual')
  })

  test('names the window on the ruler and the case to a screen reader', () => {
    const widget = mount(PairingWindow)
    expect(widget.find('.tm-pairing-limit-label').text()).toBe(`${pairing.WINDOW} min limit`)
    expect(widget.find('svg').attributes('aria-label')).toBe('Made-up gauge readings around a pass, 6 min apart, within 30, so the pass pairs.')
  })
})
