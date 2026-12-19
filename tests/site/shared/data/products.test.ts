import { range }                from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import rendered      from '../../../../docs/.vitepress/lib/rendered/products.json' with { type: 'json' }
import * as products from '../../../../docs/.vitepress/lib/shared/data/products.ts'

/**
 * A map 10 km across, 100 m to a pixel.
 */
const FRAME: products.Frame = { km: 10, tall: 50, wide: 100 }

/**
 * A product of samples east and north of the gauge, each the step of its
 * place in the run.
 */
const posed = (east: readonly number[], north: readonly number[]): products.Product =>
  ({ ...products.OPENS, samples: { east, north, step: east.map((_, at) => at) } })

describe('the products', () => {
  it('opens on the one Level 3 holds, under AVISO, and gives each a hue of its own', () => {
    expect([products.OPENS.level, products.ownerOf(products.OPENS)]).toStrictEqual(['l3', 'AVISO'])
    expect(new Set(products.PRODUCTS.map(({ hue }) => hue)).size).toBe(products.PRODUCTS.length)
  })

  it('names PO.DAAC as the owner of the service Level 2 is served by', () => {
    const owners = products.PRODUCTS.filter(({ level }) => level === 'l2').map(products.ownerOf)
    expect(owners).toStrictEqual(['PO.DAAC', 'PO.DAAC'])
  })

  it('holds a color step inside the scale for every sample', () => {
    const steps = products.PRODUCTS.flatMap(({ samples }) => samples.step)
    expect(range(0, products.STEPS, 1)).toStrictEqual(expect.arrayContaining(steps))
  })
})

describe('the levels', () => {
  it.each([
    [-0.6, '−60 cm'],
    [0, '0 cm'],
    [0.6, '+60 cm']
  ])('reads Level 3 at %d m off its middle as %s', (off, said) => {
    expect(products.LEVELS.l3.read(off)).toBe(said)
  })

  it('reads Level 2 in meters about its middle', () => {
    expect(products.LEVELS.l2.read(0)).toBe(`−${Math.abs(rendered.middle).toFixed(2)} m`)
  })
})

describe('the maps', () => {
  it.each([
    ['widest', products.WIDEST, rendered.view],
    ['narrowest', products.NARROWEST, rendered.narrowest]
  ])('sizes the %s map from the meters the record spans', (_, map, [wide, tall]) => {
    expect(map).toStrictEqual({ km: wide! / 1000, ratio: tall! / wide! })
  })
})

describe('a distance', () => {
  it.each([
    [250, '250 m'],
    [1000, '1 km'],
    [2000, '2 km'],
    [50_000, '50 km']
  ])('spells %d m as %s', (meters, said) => {
    expect(products.spelled(meters)).toBe(said)
  })
})

describe('a map', () => {
  it('stands a sample off the gauge at its middle, east to the right and north up', () => {
    expect(products.inFrame(posed([0, 1000], [0, 2000]), FRAME)).toStrictEqual([
      { at: [50, 25], step: 0 },
      { at: [60, 5], step: 1 }
    ])
  })

  it('leaves out a sample on its edge or past it, and keeps the step of each it holds', () => {
    const shown = products.inFrame(posed([5000, 0, 4999, 0], [0, 2500, 0, -2499]), FRAME)
    expect(shown.map(({ step }) => step)).toStrictEqual([2, 3])
  })

  it('takes in a sample past its edge by less than the padding', () => {
    const east = [5900, 6000]
    expect(products.inFrame(posed(east, [0, 0]), FRAME, 10).map(({ step }) => step)).toStrictEqual([0])
  })

  it('keeps the gauge’s name, the gauge, and the bar marking a kilometer clear', () => {
    const [name, mark, bar] = products.clearOf({ km: 10, tall: 200, wide: 400 })
    expect(mark).toStrictEqual({ height: 18, width: 18, x: 191, y: 91 })
    expect([name!.y, name!.height, name!.x + name!.width / 2]).toStrictEqual([68, 22, 200])
    expect(bar).toStrictEqual({ height: 30, width: 104, x: 4, y: 170 })
  })

  it.each([
    ['over the gauge', [200, 100], false],
    ['a pixel nearer than its radius', [212, 100], false],
    ['its radius off', [213, 100], true],
    ['over the bar', [40, 190], false]
  ] as const)('reads a dot %s as clear or not', (_, at, clear) => {
    expect(products.isClear(at, 4, { km: 10, tall: 200, wide: 400 })).toBe(clear)
  })
})

describe('a map’s marks', () => {
  it('draws no dot under 1.4 pixels, and a wider one as its grid', () => {
    expect(products.radiusOf(250, FRAME)).toBe(1.4)
    expect(products.radiusOf(2000, { km: 10, tall: 500, wide: 1000 })).toBe(72)
  })

  it('turns the grid so its side runs across the swath, north up', () => {
    const turn          = products.TURN * Math.PI / 180
    const [east, north] = rendered.cross
    const long          = Math.hypot(east!, north!)
    expect(Math.cos(turn) * long).toBeCloseTo(east!, 6)
    expect(-Math.sin(turn) * long).toBeCloseTo(north!, 6)
  })

  it('rings only the Level 2 samples clear of its boxes', () => {
    const frame  = { km: 10, tall: 500, wide: 1000 }
    const radius = products.radiusOf(products.OPENS.grid, frame)
    const rings  = products.loneIn(frame)
    expect(rings.length).toBeGreaterThan(0)
    expect(rings.length).toBeLessThan(rendered.lone.east.length)
    expect(rings.every(at => products.isClear(at, radius, frame))).toBe(true)
  })
})
