// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as gauges  from '../../../lib/shared/gauges/map/stations.ts'
import { CoastMap } from '../../../theme/shared/coast-map.tsx'
import { test }     from '../../common/harness/mounting.ts'

const ANCHOR  = gauges.STATIONS.find(station => station.anchor)!.station
const MACHIAS = 'Hohonu_tide_Machias_radar'
const TARGET  = gauges.STATIONS.find(station => !station.anchor)!.station

const at  = (station: string): string => `[data-station="${station}"]`
const pin = (station: string): SVGElement => document.querySelector(`[data-plate] ${at(station)}`)!

/**
 * The map on an empty page picking `picked`, offering the gauges `offered`.
 */
const picking = (picked: string | null, offered: readonly string[] | null = null) =>
  mount(CoastMap, { attachTo: document.body, props: { offered, picked } })

describe('a map a page picks a gauge on', () => {
  test('rings the pin of the picked gauge’s place alone', () => {
    picking(TARGET)
    expect(document.querySelectorAll('[data-picked]')).toHaveLength(1)
    expect(pin(TARGET).dataset).toHaveProperty('picked')
  })

  test.each([['a press', 'click', {}], ['Enter', 'keydown', { key: 'Enter' }], ['the space bar', 'keydown', { key: ' ' }]] as const)(
    'picks the gauge of the place %s reaches',
    async (_, sent, detail) => {
      const drawn = picking(TARGET)
      await drawn.find(at(ANCHOR)).trigger(sent, detail)
      expect(drawn.emitted('update:picked')).toStrictEqual([[ANCHOR]])
    }
  )

  test('picks the gauge it offers at a place holding two', async () => {
    const site  = gauges.SITE_OF.get(MACHIAS)!
    const drawn = picking(TARGET, [site.at(-1)!.station])
    await drawn.find(at(site[0]!.station)).trigger('click')
    expect(drawn.emitted('update:picked')).toStrictEqual([[site.at(-1)!.station]])
  })

  test('sets back a place it offers no gauge at, and picks nothing there', async () => {
    const drawn = picking(TARGET, [TARGET])
    await drawn.find(at(ANCHOR)).trigger('click')
    expect(pin(ANCHOR).dataset).toHaveProperty('unoffered')
    expect(pin(TARGET).dataset).not.toHaveProperty('unoffered')
    expect(drawn.emitted('update:picked')).toBeUndefined()
  })

  test('picks nothing where the page hands it no gauge', async () => {
    const drawn = mount(CoastMap, { attachTo: document.body })
    await drawn.find(at(ANCHOR)).trigger('click')
    expect(drawn.emitted('update:picked')).toBeUndefined()
    expect(document.querySelector('[data-picking]')).toBeNull()
  })
})
