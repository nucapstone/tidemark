import { describe, expect, it } from 'vitest'

import * as schemas from '../../../../docs/.vitepress/lib/shared/offset/schemas.ts'
import stations     from '../../../../docs/.vitepress/lib/rendered/stations.json' with { type: 'json' }

describe('the gauge the catalog measures an offset for from a bench mark', () => {
  const row = stations.find(station => station.navd88_offset_route === 'mark')!

  it('reads the first gauge’s mark and both offsets from its row of the catalog', () => {
    const { mark, name, offset, vdatum } = schemas.MARKED
    expect({ mark, name, offset, vdatum }).toStrictEqual({
      mark   : row.navd88_offset_mark,
      name   : row.name,
      offset : { meters: row.navd88_offset_m, sigma: row.navd88_offset_uncertainty_m },
      vdatum : { meters: row.vdatum_offset_m, sigma: row.vdatum_uncertainty_m }
    })
  })

  it('reads the epoch its tidal datums average over, set with an en dash', () => {
    expect(schemas.MARKED.epoch).toBe(row.datum_epoch!.replace('-', '–'))
  })

  it('takes the offset less VDatum’s', () => {
    expect(schemas.MARKED.less).toBeCloseTo(row.navd88_offset_m! - row.vdatum_offset_m!, 6)
  })

  it.each([
    [-1.821, '−1.821'],
    [0, '0.000'],
    [0.5, '0.500']
  ])('writes %d meters as %s', (meters, written) => {
    expect(schemas.signed(meters)).toBe(written)
  })

  it.each([
    [-1.821, '−1.821 m'],
    [1, '1.000 m']
  ])('writes a height of %d in meters as %s', (height, written) => {
    expect(schemas.meters(height)).toBe(written)
  })
})
