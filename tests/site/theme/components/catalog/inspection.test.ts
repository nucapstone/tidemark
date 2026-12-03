// @vitest-environment happy-dom
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { COLUMNS, GROUPS, filledBy } from '../../../../../docs/.vitepress/lib/shared/catalog/catalog.ts'
import { CATALOG }                   from '../../../../../docs/.vitepress/lib/shared/catalog/schemas.ts'
import { Inspection }                from '../../../../../docs/.vitepress/theme/components/catalog/inspection.ts'
import { test }                      from '../../../common/harness/mounting.ts'

/**
 * The names of the columns the place `filled` fills.
 */
const fills = (filled: string): string[] => filledBy(filled).map(column => column.name)

describe('opening a place', () => {
  test('opens on the first place and the first column it fills, holding no gauge', () => {
    const inspection = new Inspection()
    expect([inspection.opened.value, inspection.picked.value, inspection.gauge.value])
      .toStrictEqual([CATALOG.places[0]!.filled, GROUPS[0]!.columns[0]!.name, null])
  })

  test('keeps the picked column where the place opened fills it too', () => {
    const inspection = new Inspection()
    inspection.picked.value = 'station'
    inspection.open('CO-OPS')
    expect([inspection.opened.value, inspection.picked.value]).toStrictEqual(['CO-OPS', 'station'])
  })

  test.each(CATALOG.places.map(place => place.filled))('picks the first column %s fills where it fills none picked', filled => {
    const inspection = new Inspection()
    inspection.picked.value = 'no such column'
    inspection.open(filled)
    expect(inspection.picked.value).toBe(fills(filled)[0])
  })

  test('shows the place a reader points at ahead of the one open', () => {
    const inspection = new Inspection()
    inspection.peeking.value = 'The vendor and CO-OPS'
    expect(inspection.showing.value).toBe('The vendor and CO-OPS')
    inspection.peeking.value = null
    expect(inspection.showing.value).toBe(inspection.opened.value)
  })
})

describe('the gauge in focus', () => {
  test('reads the gauge pointed at ahead of the one held', () => {
    const inspection = new Inspection()
    inspection.pinned.value = 'NWLON_8418150'
    inspection.pointed.value = 'NWLON_8410140'
    expect(inspection.gauge.value).toBe('NWLON_8410140')
    inspection.pointed.value = null
    expect(inspection.gauge.value).toBe('NWLON_8418150')
  })
})

describe('showing a column', () => {
  test('lets the lit value go once the card shows another column', async () => {
    const inspection = new Inspection()
    inspection.lit.value = 1
    inspection.hold(COLUMNS.find(column => column.name !== inspection.shown.value)!.name)
    await nextTick()
    expect(inspection.lit.value).toBeNull()
  })
})
