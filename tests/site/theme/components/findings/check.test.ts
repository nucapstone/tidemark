// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as tides         from '../../../../../docs/.vitepress/lib/shared/findings/tides.ts'
import { NoaaCheck }      from '../../../../../docs/.vitepress/theme/components/findings/check.tsx'
import { NAMED, tilesIn } from '../../../common/findings/tides.ts'
import { resizing, test } from '../../../common/harness/mounting.ts'

describe('the check against NOAA', () => {
  test('names each constituent in its key, as the short records figure does', () => {
    expect(tilesIn(mount(NoaaCheck))).toStrictEqual(NAMED)
  })

  test('sets one row for each station in each panel, a dot for each constituent', () => {
    const widget = mount(NoaaCheck)
    const panels = widget.findAll('svg[role=img]')
    expect(panels.map(panel => panel.attributes('aria-label'))).toStrictEqual(['The fit less NOAA, wave height', 'The fit less NOAA, timing'])
    expect(panels.map(panel => [panel.findAll('[data-part=station]').map(row => row.find('text').text()),
      panel.findAll('[data-part=station] circle').length])).toStrictEqual(panels.map(() => [[...tides.STATIONS], tides.CHECKED.length]))
    expect(widget.text()).toContain('Timing, fit less NOAA, degrees')
  })

  test('stacks its panels in a narrow column', async () => {
    const resize = resizing()
    const widget = mount(NoaaCheck)
    await resize(390)
    expect(widget.find('[data-visual=tide-check]').classes()).not.toContain('grid-cols-2')
  })

  test('folds a row for each station and constituent shut as a table', () => {
    expect(mount(NoaaCheck).findAll('details tbody tr')).toHaveLength(tides.CHECKED.length)
  })
})
