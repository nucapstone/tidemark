import { describe, expect, it } from 'vitest'

import { STUDIES } from '../../../../../../docs/classroom/presentations/2.0/slides/studies.ts'
import { figures } from '../../../../common/presentations/figures.ts'

describe('the figures the 2.0 studies slide types in', () => {
  it('rounds Hay’s comparison with the buoys to centimeters from the study’s page', () => {
    const compared = /mean of −([\d.]+) mm and a standard deviation of \*\*([\d.]+) mm/u
    const [mean, spread] = figures('pages/studies/satellite.md', compared)
    const { fig, note } = STUDIES.find(study => study.plot === 'hay')!
    expect({ fig, note }).toStrictEqual({
      fig: `About ${Math.round(mean! / 10)} cm`,
      note: `on average; ${(spread! / 10).toFixed(1)} cm spread`
    })
  })
})
