// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as pairing                  from '../../../../../docs/.vitepress/lib/shared/pairing/pairing.ts'
import { PairingWindow }             from '../../../../../docs/.vitepress/theme/components/pairing/pairing.tsx'
import { optionsIn, pick, pickedIn } from '../../../common/harness/controls.ts'
import { resizing, test }            from '../../../common/harness/mounting.ts'

describe('the pairing drawing', () => {
  test('opens on the usual cadence, one point for each reading, the pass paired', () => {
    const widget = mount(PairingWindow)
    expect(pickedIn(widget).text()).toBe('Every 6 min')
    expect(widget.findAll('[data-part=reading]')).toHaveLength(pairing.readingsOf('regular').length)
    expect(widget.findAll('[data-part=residual]')).toHaveLength(1)
    expect(widget.find('[data-part=said]').text()).toBe('6 min apart, within 30, so the pass pairs')
  })

  test('still pairs the pass with readings the window apart', async () => {
    const widget = mount(PairingWindow)
    await pick(optionsIn(widget)[1]!)
    expect(widget.findAll('[data-part=residual]')).toHaveLength(1)
    expect(widget.findAll('[data-part=gap]')).toHaveLength(0)
  })

  test('pairs the pass with no level across an outage, the gap dashed', async () => {
    const widget = mount(PairingWindow)
    await pick(optionsIn(widget).at(-1)!)
    expect(widget.findAll('[data-part=residual]')).toHaveLength(0)
    expect(widget.findAll('[data-part=gap]').length).toBeGreaterThan(0)
    expect(widget.findAll('[data-part=missing]').map(words => words.text())).toContain('no level, so no residual')
  })

  test('names the window on the ruler and the case to a screen reader', () => {
    const widget = mount(PairingWindow)
    expect(widget.find('[data-part=limit]').text()).toBe(`${pairing.WINDOW} min limit`)
    expect(widget.find('svg').attributes('aria-label')).toBe('Made-up gauge readings around a pass, 6 min apart, within 30, so the pass pairs.')
  })

  test('draws the narrow layout on a phone at the column\'s width with the same readings, ticked once an hour', async () => {
    const resize = resizing()
    const narrow = mount(PairingWindow, { attachTo: document.body })
    await resize(342)
    expect(narrow.findAll('[data-part=reading]')).toHaveLength(pairing.readingsOf('regular').length)
    expect(narrow.findAll('svg text').map(label => label.text())).toContain('+60 min')
    expect(narrow.find('svg').attributes('viewBox')).toMatch(/^0 0 342 /u)
    expect(narrow.findAll('[data-part=said] tspan').map(line => line.text())).toStrictEqual(['6 min apart, within 30,', 'so the pass pairs'])
  })
})
