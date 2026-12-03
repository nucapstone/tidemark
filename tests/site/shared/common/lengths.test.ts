import { describe, expect, it } from 'vitest'

import * as lengths from '../../../../docs/.vitepress/lib/shared/common/lengths.ts'

describe('the lengths the figures set', () => {
  it.each([
    [3.25, {}, '3.3 cm'],
    [-75.76, {}, '−75.8 cm'],
    [-2786.94, {}, '−2 786.9 cm'],
    [-0.04, {}, '0.0 cm'],
    [3.25, { signed: true }, '+3.3 cm'],
    [0, { signed: true }, '0.0 cm'],
    [-100, { trimmed: true }, '−100 cm'],
    [2.5, { trimmed: true }, '2.5 cm']
  ] as const)('writes %d centimeters under %o as %s', (value, figuring, said) => {
    expect(lengths.centimeters(value, figuring)).toBe(said)
  })

  it('rounds a figure half away from zero on its decimal digits', () => {
    expect([lengths.figure(2.65), lengths.figure(-2.65)]).toStrictEqual(['2.7', '−2.7'])
  })
})
