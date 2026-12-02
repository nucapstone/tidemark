import { describe, expect, it } from 'vitest'

import * as spreads from '../../../../docs/.vitepress/lib/shared/findings/spreads.ts'

describe('the spreads `tidemark measure` ships', () => {
  it('leaves out the processing baseline and keeps the pooled bin', () => {
    expect(spreads.SPREADS.map(spread => spread.condition)).not.toContain('baseline')
    expect(spreads.SPREADS.map(spread => spread.condition)).toContain('all')
  })

  it('offers Level 3 first, naming the correction each level leaves for last', () => {
    expect(spreads.PRODUCTS[0]).toStrictEqual({ correction: 'calibration', key: 'l3 Unsmoothed', label: 'Level 3 Unsmoothed' })
    expect(spreads.PRODUCTS.filter(product => product.key.startsWith('l2')).filter(product => product.correction !== 'crossover correction')).toStrictEqual([])
  })

  it('names a product of a level it does not know by its key, leaving the correction general', () => {
    expect(spreads.productsIn([{ file: 'Unsmoothed', level: 'l9' }]))
      .toStrictEqual([{ correction: 'correction', key: 'l9 Unsmoothed', label: 'l9 Unsmoothed' }])
  })

  it('orders each condition’s bins from their lowest edge, each beside both series', () => {
    const bins = spreads.binsOf('l3 Unsmoothed', 'cross_track')
    expect(bins[0]!.bin).toMatch(/^\[-inf, /u)
    expect(bins.map(bin => [bin.applied?.corrected, bin.leftOut?.corrected])).toStrictEqual(bins.map(() => [true, false]))
  })

  it('reads the pooled spread with the correction applied and left out', () => {
    expect([spreads.pooledOf('l3 Unsmoothed', true)!.corrected, spreads.pooledOf('l3 Unsmoothed', false)!.corrected])
      .toStrictEqual([true, false])
    expect(spreads.pooledOf('no such product', true)).toBeUndefined()
  })
})

describe('the words and the axis the panels set', () => {
  it.each([
    ['cross_track', '[-inf, 10.0)', '<10 km'],
    ['cross_track', '[10.0, 20.0)', '10–20 km'],
    ['cross_track', '[60.0, inf)', '≥60 km'],
    ['coast', '[1000.0, 2000.0)', '1–2 km'],
    ['nearest', '[1.0, 3.0)', '1–3 min'],
    ['waves', '[1.25, 3.19)', '1.25–3.19 m'],
    ['waves', 'all', 'all']
  ] as const)('names the %s bin %s as %s', (condition, bin, named) => {
    expect(spreads.binNamed(condition, bin)).toBe(named)
  })

  it('leaves the unit to the axis title under an axis', () => {
    expect(spreads.binNamed('cross_track', '[10.0, 20.0)', { bare: true })).toBe('10–20')
  })

  it('ticks a log axis on every step between its ends', () => {
    expect(spreads.ticksOf(3, 60)).toStrictEqual([5, 10, 20, 50])
  })
})
