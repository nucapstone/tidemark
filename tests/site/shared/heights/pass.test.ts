import { describe, expect, it } from 'vitest'

import * as pass   from '../../../../docs/.vitepress/lib/shared/heights/pass.ts'
import { HEIGHTS } from '../../../../docs/.vitepress/lib/shared/heights/schemas.ts'

/**
 * The default settings within a kilometer of the gauge, which leave a few
 * dozen samples for each resample to draw from.
 */
const NEAR: pass.Settings = { ...pass.DEFAULTS, radius: 1000 }

/**
 * A sample at `distance` meters from the gauge with height `height`, standing
 * in for one the pass carries.
 */
const posed = (height: number, distance = 100, error: number | null = 0.03): pass.Sample => ({
  ...pass.SAMPLES[0]!,
  distance,
  error,
  height
})

describe('the pass the widget draws', () => {
  it('opens on the defaults `tidemark run` takes', () => {
    expect(pass.DEFAULTS).toStrictEqual({
      coast     : 1,
      fewest    : 5,
      radius    : 5000,
      reduction : 'median',
      surfaces  : ['continental_water', 'open_ocean']
    })
    expect(pass.RESAMPLES).toBe(1000)
  })

  it('holds every sample within the radius the samples were kept within', () => {
    expect(pass.SAMPLES.length).toBeGreaterThan(0)
    expect(pass.SAMPLES.filter(sample => !(sample.distance <= pass.PASS.radius))).toStrictEqual([])
  })

  it('leaves out every sample over land, and offers no switch for it', () => {
    expect(pass.SAMPLES.filter(sample => sample.surface === 'land')).toStrictEqual([])
    expect(pass.SURFACES).not.toContain('land')
  })

  it('reaches each cell at most half a pixel toward each neighbor on its line', () => {
    const reaches = pass.SAMPLES.flatMap(sample => [sample.left, sample.right])
    expect(Math.min(...reaches)).toBeGreaterThan(0)
    expect(Math.max(...reaches)).toBeLessThanOrEqual(HEIGHTS.pixel / 2)
  })

  it('draws each cell as four corners around its sample', () => {
    const sample  = pass.SAMPLES[0]!
    const corners = pass.cell(sample)
    expect(corners).toHaveLength(4)
    expect(corners.reduce((sum, [east]) => sum + east, 0) / 4)
      .toBeCloseTo(sample.east + (sample.right - sample.left) / 2 * pass.PASS.grid.cross[0], 6)
  })

  it('runs the swath’s outer edge across the circle, a swath’s width from the track', () => {
    const [from, to] = pass.OPENING.edge()
    expect(Math.hypot(to[0] - from[0], to[1] - from[1])).toBeGreaterThan(2 * pass.PASS.radius)
  })
})

describe('the selection', () => {
  it('keeps the samples within the radius over a surface it admits', () => {
    const { usable, within } = pass.selected(pass.DEFAULTS)
    expect(within.filter(sample => !(sample.distance <= pass.DEFAULTS.radius))).toStrictEqual([])
    expect(usable.filter(sample => !pass.DEFAULTS.surfaces.includes(sample.surface))).toStrictEqual([])
    expect(usable.length).toBeLessThan(within.length)
  })

  it('keeps every sample at a coast distance of zero, and only those far enough out to sea above it', () => {
    const open  = pass.selected({ ...pass.DEFAULTS, coast: 0, surfaces: pass.SURFACES })
    const coast = pass.selected({ ...pass.DEFAULTS, coast: 1000, surfaces: pass.SURFACES })
    expect(open.usable).toHaveLength(open.within.length)
    expect(Math.min(...coast.usable.map(sample => sample.coast))).toBeGreaterThanOrEqual(1000)
    expect(coast.usable.length).toBeLessThan(open.usable.length)
  })

  it('keeps no sample where no surface is admitted', () => {
    expect(pass.selected({ ...pass.DEFAULTS, surfaces: [] }).usable).toHaveLength(0)
  })
})

describe('the reduction', () => {
  it.each([
    ['median', [true, true, true, true, true, true]],
    ['clipped', [true, true, true, true, true, false]]
  ] as const)('keeps under the %s reduction what it should', (reduction, marked) => {
    expect(pass.kept([0, 0.01, -0.01, 0.02, -0.02, 5], reduction)).toStrictEqual(marked)
  })

  it('reduces the samples to their median with every uncertainty a quarter of them reads', () => {
    const usable  = [0, 0.01, -0.01, 0.02, -0.02, 0.03, -0.03, 0.04].map(height => posed(height))
    const reduced = pass.reduced(usable, 'median', 200)
    const scale   = Math.sqrt(Math.PI / 2 / 2)
    expect(reduced.height).toBeCloseTo(0.005, 10)
    expect(reduced.count).toBe(8)
    expect(reduced.analytic).toBeCloseTo(scale * reduced.spread, 10)
    expect(reduced.swot).toBeCloseTo(scale * 0.03, 10)
    expect(reduced.bootstrap).toBeGreaterThan(0)
  })

  it('draws the same resamples on every run, and states no product uncertainty where no sample carries one', () => {
    const usable = [0.1, 0.2, 0.3, 0.4, 0.5].map(height => posed(height, 100, null))
    expect(pass.reduced(usable, 'clipped', 50)).toStrictEqual(pass.reduced(usable, 'clipped', 50))
    expect(pass.reduced(usable, 'clipped', 50).swot).toBeNull()
  })

  it('reduces the real pass at the default settings to the median of its usable samples', () => {
    const reduced = pass.reduced(pass.selected(pass.DEFAULTS).usable, 'median', 100)
    expect(reduced.height).toBeCloseTo(-24.889, 3)
  })
})

describe('the reductions the talk and the widget share', () => {
  it.each([
    { name: 'the defaults within 1 km',              settings: NEAR },
    { name: 'the clipped reduction within 1 km',     settings: { ...NEAR, reduction: 'clipped' } },
    { name: 'the defaults within 1.25 km',           settings: { ...NEAR, radius: 1250 } },
    { name: 'a coast distance of 250 m within 1 km', settings: { ...NEAR, coast: 250 } },
    { name: 'every surface within 1 km',             settings: { ...NEAR, surfaces: pass.SURFACES } }
  ] as const)(
      'reduces the pass under $name as a fresh reduction does while the defaults within 1 km are held, '
    + 'and gives that one again for equal settings',
    ({ settings }) => {
      pass.reductionOf(NEAR)
      const reduced = pass.reductionOf(settings)
      const fresh   = pass.reduced(pass.selected(settings).usable, settings.reduction, pass.RESAMPLES)
      const equal   = { ...settings, fewest: settings.fewest + 1, surfaces: [...settings.surfaces] }
      expect(reduced).toStrictEqual(fresh)
      expect(pass.reductionOf(equal)).toBe(reduced)
    }
  )

  it('holds the `HELD` reductions read or made most recently, dropping the one read longest ago', () => {
    const { cache, generateKey } = pass.reductionOf
    const filled                 = Array.from({ length: pass.HELD }, (_, at) => `filled ${at}`)
    const made                   = pass.reductionOf(NEAR)
    for (const key of filled) cache.set(key, made)
    expect(cache.has(generateKey(NEAR))).toBe(false)
    expect(filled.filter(key => !cache.has(key))).toStrictEqual([])
    for (const key of filled) cache.delete(key)
  })
})

describe('the uncertainties as the widget writes them', () => {
  it.each([
    { meters: 0.0503, want: '5.03 cm' },
    { meters: 0.0015, want: '0.15 cm' },
    { meters: null,   want: 'none'    }
  ])('writes $meters m as $want', ({ meters, want }) => {
    expect(pass.centimeters(meters)).toBe(want)
  })
})
