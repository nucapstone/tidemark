import { describe, expect, it } from 'vitest'

import * as schemas from '../../../lib/shared/offset/schemas.ts'
import stations     from '../../../lib/rendered/stations.json' with { type: 'json' }

describe('the gauge the catalog measures an offset for from a bench mark', () => {
  it('reads the first gauge the catalog reaches from a mark', () => {
    expect(schemas.MARKED.name).toBe(stations.find(row => row.navd88_offset_route === 'mark')!.name)
  })

  it('reads Bar Harbor’s mark and both offsets', () => {
    const { mark, name, offset, vdatum } = schemas.MARKED
    expect({ mark, name, offset, vdatum }).toStrictEqual({
      mark   : 'PE0281',
      name   : 'Bar Harbor',
      offset : { meters: -1.821, sigma: 0.018 },
      vdatum : { meters: -1.812, sigma: 0.117 }
    })
  })

  it('reads the epoch its tidal datums average over, set with an en dash', () => {
    expect(schemas.MARKED.epoch).toBe('1983–2001')
  })

  it('takes the offset less VDatum’s', () => {
    expect(schemas.MARKED.less).toBeCloseTo(-0.009, 6)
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
