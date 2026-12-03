import { describe, expect, it } from 'vitest'

import { seeded } from '../../../../../docs/classroom/presentations/stage/random.ts'

describe('seeded noise', () => {
  it('draws the same run of numbers for one seed, each from zero up to one', () => {
    const [one, other] = [seeded(88), seeded(88)]
    const drawn        = Array.from({ length: 64 }, () => one())
    expect(drawn).toStrictEqual(Array.from({ length: 64 }, () => other()))
    expect(Math.min(...drawn)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...drawn)).toBeLessThan(1)
  })

  it('keeps the draws the schematic and the closing were picked from', () => {
    const random = seeded(59)
    expect([random(), random(), random()].map(value => value.toFixed(6))).toMatchSnapshot()
  })
})
