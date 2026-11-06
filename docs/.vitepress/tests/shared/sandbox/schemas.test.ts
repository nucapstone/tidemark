import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { POINTS, pointsOf, readingData, stamped, stampedOf } from '../../../lib/shared/sandbox/schemas.ts'
import { built }                                             from '../../common/sandbox/built.ts'

/**
 * The file `docs:render` writes for the site under `name`.
 */
const rendered = (name: string): URL => new URL(`../../../lib/rendered/${name}`, import.meta.url)

describe('the points one series of a visual’s data holds', () => {
  it.each([
    { name: 'a column of values', value: { height: [1, 2, 3] }, points: 3 },
    { name: 'a line’s coordinates inside a list of rows', value: [{ track: [[0, 0], [1, 1], [2, 2], [3, 3]] }], points: 4 },
    { name: 'a value holding no list', value: { radius: 6_371_008.8 }, points: 0 }
  ])('counts the longest list in $name', ({ points, value }) => {
    expect(pointsOf(value)).toBe(points)
  })

  it('allows two points for each pixel column of the plate drawn at twice its width, and refuses one more', () => {
    expect([POINTS, pointsOf({ samples: { height: Array.from({ length: POINTS + 1 }, () => 0) } }) > POINTS])
      .toStrictEqual([3840, true])
  })
})

describe('the visuals a stamp stands beneath', () => {
  it.each([
    { key: 'catalog',       reads: true  },
    { key: 'kit',           reads: true  },
    { key: 'pass',          reads: true  },
    { key: 'error_sources', reads: false },
    { key: 'graph',         reads: false },
    { key: 'palette',       reads: false }
  ])('stamps $key where it reads a file of DATA: $reads', ({ key, reads }) => {
    expect(stamped(built.visuals.find(each => each.key === key)!)).toBe(reads)
  })

  it.each([
    { key: 'kit',     found: 'kit'     },
    { key: 'palette', found: undefined },
    { key: 'sandbox', found: undefined },
    { key: undefined, found: undefined }
  ])('finds the visual reading data under $key: $found', ({ found, key }) => {
    expect(stampedOf(built.visuals, key)?.key).toBe(found)
  })
})

describe.each(readingData(built.visuals))('the data $key reads', visual => {
  it.each(visual.data)(`holds at most ${POINTS} points in any one series of %s`, file => {
    expect(pointsOf(JSON.parse(fs.readFileSync(rendered(file), 'utf8')))).toBeLessThanOrEqual(POINTS)
  })
})
