import { describe, expect, it } from 'vitest'

import { Plate } from '../../../../../docs/.vitepress/lib/shared/front/cycle/plate.ts'
import { SETTLING } from '../../../../../docs/.vitepress/lib/shared/front/cycle/schemas.ts'
import { GAUGES } from '../../../../../docs/classroom/presentations/stage/gauges.ts'
import { fitOf, recorded } from '../../../../../docs/classroom/presentations/stage/site.ts'

describe('the stage’s coast', () => {
  it('is the site’s own unless a talk asks for the recorded one', () => {
    const own = new Plate(GAUGES, { ...SETTLING.plate, height: 900, pad: 26, width: 1600 })
    expect(fitOf([0, 0, 1600, 900]).shore).toBe(own.shore)
  })
})

describe('the recorded talk’s coast', () => {
  const fit = recorded.fitOf([0, 0, 1600, 900])
  const rings = fit.shore.split('M').slice(1)
  const [west, south] = fit.at({ latitude: 44, longitude: -71.1 })
  const [east] = fit.at({ latitude: 44, longitude: -66.5 })
  const points = rings.map(ring =>
    ring
      .slice(0, -1)
      .split('L')
      .map(point => point.split(',').map(Number))
  )

  it('draws the recording’s rings, and one island north of its frame that the recording leaves out', () => {
    expect([rings.length, points.flat().length]).toStrictEqual([287, 6486])
  })

  it('stands every point on the recording’s grid, a tenth of its 1600 across', () => {
    const unit = (east - west) / 1600
    const astray = points.flat().filter(([x, y]) => {
      const drawn = [(x! - west) / unit, 450 + (y! - south) / unit]
      return drawn.some(value => Math.abs(value * 10 - Math.round(value * 10)) > 0.2)
    })
    expect(astray).toStrictEqual([])
  })
})
