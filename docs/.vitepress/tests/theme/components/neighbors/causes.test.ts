// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { HOURLY, SIDES } from '../../../../lib/shared/neighbors/neighbors.ts'
import { TwoCauses }     from '../../../../theme/components/neighbors/causes.tsx'
import { test }          from '../../../common/harness/mounting.ts'

/**
 * Each side of a gauge publishing its level high, a row of the first card.
 */
const HIGH = SIDES.filter(side => side.station !== HOURLY)

describe('the two causes of the large target biases', () => {
  test('draws one row for each side of a gauge publishing its level high, and the brook apart beneath them', () => {
    const widget = mount(TwoCauses)
    expect(widget.findAll('[data-part=row]').map(row => row.attributes('data-station'))).toStrictEqual(HIGH.map(side => side.station))
    expect(widget.text()).toContain(SIDES.find(side => side.station === HOURLY)!.label)
  })

  test('names the neighbor and the passes of the row a press holds, and lets it go on a second press', async () => {
    const widget = mount(TwoCauses)
    const row    = widget.findAll('[data-part=row]')[1]!
    await row.trigger('click')
    expect(row.attributes('aria-pressed')).toBe('true')
    expect(widget.text()).toContain(`${HIGH[1]!.neighbor_label} · ${HIGH[1]!.passes} passes`)
    await row.trigger('keydown', { key: 'Enter' })
    expect(widget.text()).toContain('Press a gauge')
  })

  test('folds every side’s numbers shut as a table', () => {
    expect(mount(TwoCauses).findAll('details tbody tr')).toHaveLength(SIDES.length)
  })
})
