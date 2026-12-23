import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { DUE, HELD } from '../../../../../../docs/classroom/presentations/2.0/slides/data-column.ts'
import { STUDIES } from '../../../../../../docs/classroom/presentations/2.0/slides/studies.ts'

const DOCS = new URL('../../../../../../docs/', import.meta.url)

/**
 * The figures `pattern` captures in the page at `path`, their thousands
 * separators dropped.
 */
function figures(path: string, pattern: RegExp): number[] {
  return pattern
    .exec(fs.readFileSync(new URL(path, DOCS), 'utf8'))!
    .slice(1)
    .map(figure => Number(figure.replaceAll(',', '')))
}

describe('the figures the 2.0 slides type in', () => {
  it('counts the looks due and held as the exploration report does', () => {
    const counted = /Of the ([\d,]+) times a pass was due .* we fetched hold ([\d,]+),/u
    expect([DUE, HELD]).toStrictEqual(figures('classroom/documents/eda.md', counted))
  })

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
