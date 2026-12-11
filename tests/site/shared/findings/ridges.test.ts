import { describe, expect, it } from 'vitest'

import * as ridges from '../../../../docs/.vitepress/lib/shared/findings/ridges.ts'
import { GAUGES }  from '../../../../docs/.vitepress/lib/shared/residuals/residuals.ts'

const [ANCHORS, TARGETS, FAR] = ridges.GROUPS

const named = (label: string): ridges.Ridge => ridges.RIDGES.find(gauge => gauge.label.startsWith(label))!

const measured = (gauge: (typeof GAUGES)[number]): boolean => gauge.bias !== null && gauge.deviation !== null

describe('the ridges', () => {
  it('draws every gauge holding a bias and a spread, each over the passes the screen keeps', () => {
    expect(ridges.RIDGES.map(gauge => gauge.station)).toStrictEqual(GAUGES.filter(measured).map(gauge => gauge.station))
    for (const gauge of ridges.RIDGES) {
      expect(gauge.kept).toHaveLength(gauge.passes)
      expect(gauge.kept).toStrictEqual(gauge.kept.toSorted((a, b) => a - b))
    }
  })

  it('sets the anchors apart, the targets beside them, and the targets far below zero on their own', () => {
    expect(ridges.GROUPS.map(group => [group.key, group.gauges.length])).toStrictEqual([['anchors', 6], ['targets', 12], ['far', 4]])
    expect(ANCHORS!.gauges.every(gauge => gauge.anchor)).toBe(true)
    expect([...FAR!.gauges, ...TARGETS!.gauges].map(gauge => gauge.anchor)).not.toContain(true)
    expect(Math.max(...FAR!.gauges.map(gauge => gauge.bias))).toBeLessThan(ridges.FAR)
    expect(Math.min(...TARGETS!.gauges.map(gauge => gauge.bias))).toBeGreaterThanOrEqual(ridges.FAR)
  })

  it('orders each group by its gauges’ bias and gives the far four a scale reaching below them', () => {
    for (const { gauges } of ridges.GROUPS) expect(gauges.map(gauge => gauge.bias)).toStrictEqual(gauges.map(gauge => gauge.bias).toSorted((a, b) => a - b))
    expect([ANCHORS!.axis, TARGETS!.axis, FAR!.axis]).toStrictEqual([ridges.AXES.main, ridges.AXES.main, ridges.AXES.deep])
    expect(Math.min(...FAR!.gauges.map(gauge => gauge.bias))).toBeGreaterThan(ridges.AXES.deep.from)
  })

  it('names a gauge by its short name where the catalog’s label runs long, else by its first part', () => {
    expect(named('Stonington').short).toBe('Stonington')
    expect(named('Cape Neddick').short).toBe('Cape Neddick')
    expect(named('Bar Harbor').short).toBe('Bar Harbor')
  })
})

describe('a density', () => {
  it('piles a gauge’s passes into one unit of area across its scale', () => {
    const gauge          = named('Bar Harbor')
    const { at, density } = ridges.SAMPLED.get(gauge.station)!
    const area = density.reduce((sum, height) => sum + height * ridges.AXES.main.step, 0)
    expect(at[0]).toBe(ridges.AXES.main.from)
    expect(area).toBeCloseTo(1, 1)
  })

  it('holds its bandwidth to the least it is given', () => {
    expect(ridges.bandwidthOf([0, 0, 0, 0], 0, 1.2)).toBe(1.2)
    expect(ridges.bandwidthOf([-100, -50, 0, 50, 100], 80, 1.2)).toBeGreaterThan(1.2)
  })

  it('peaks at the height its own ridge is drawn to, and reaches no higher than the lift', () => {
    const gauge  = named('Bar Harbor')
    const points = ridges.ridgePoints(gauge, value => value, 100, 40)
    expect(Math.min(...points.map(([, y]) => y))).toBe(60)
    expect(Math.max(...points.map(([, y]) => y))).toBeLessThanOrEqual(100)
  })

  it('cuts a mountain the scale ends before it has fallen, and no narrow one', () => {
    expect(ridges.cutOf(named('Bar Harbor'))).toStrictEqual([false, false])
    expect(ridges.cutOf(named('Lindsey Brook'))[0]).toBe(true)
    expect(ridges.cutIn(FAR!)).toBeGreaterThanOrEqual(1)
  })
})

describe('the shapes', () => {
  it('closes a ridge down to its base as an area to fill', () => {
    expect(ridges.areaOf([[0, 5], [10, 1]], 8)).toBe('M0 8 L0 5 L10 1 L10 8 Z')
  })

  it('reads the height of a ridge at the sample nearest a position', () => {
    expect(ridges.heightAt([[0, 5], [10, 1], [20, 3]], 12)).toBe(1)
  })

  it('places a residual across its row and holds one past the scale to its end', () => {
    const x = ridges.xOn(ridges.AXES.main, 100, 200)
    expect([x(-30), x(5), x(40), x(-999), x(999)]).toStrictEqual([100, 150, 200, 100, 200])
  })

  it('counts the rows between a gauge and the one pointed at, another group’s far away', () => {
    const [first, , third] = ANCHORS!.gauges
    expect([ridges.awayOf(third!, first!), ridges.awayOf(first!, first!)]).toStrictEqual([2, 0])
    expect(ridges.awayOf(TARGETS!.gauges[0]!, first!)).toBe(ridges.FARAWAY)
  })
})

describe('the states of a figure', () => {
  it.each([
    [0, 0], [5, 0], [5.1, 1], [10, 1], [10.1, 2], [-293.9, 2]
  ])('puts %s cm in the state numbered %s', (value, index) => {
    expect(ridges.stateOf(value)).toBe(ridges.STATES[index]!)
  })

  it('fills a bar at the farthest bias and the widest spread among the gauges that share a scale', () => {
    const near = ridges.RIDGES.filter(gauge => !gauge.far)
    expect(ridges.FARTHEST).toBe(Math.max(...near.map(gauge => Math.abs(gauge.bias))))
    expect(ridges.WIDEST).toBe(Math.max(...near.map(gauge => gauge.deviation)))
  })
})

describe('what a row reads out', () => {
  it('gives every statistic of the gauge in words', () => {
    const gauge = named('Bar Harbor')
    expect(ridges.said(gauge)).toBe(
      'Bar Harbor, anchor: bias +5.4 cm, standard deviation 3.1 cm, RMSD 6.3 cm, mean absolute 5.6 cm, '
      + 'median +5.3 cm, MAD 2.1 cm, correlation 1.000, 87 passes, 2 screened'
    )
  })

  it('leads with the short name a row writes where the label does not open on it', () => {
    const gauge = { ...named('Bar Harbor'), short: 'The Harbor' }
    expect(ridges.said(gauge)).toMatch(/^The Harbor, Bar Harbor/u)
  })

  it('says a statistic undefined where the gauge holds none', () => {
    expect(ridges.said({ ...named('Bar Harbor'), correlation: null, mean_absolute: null, rmsd: null })).toContain(
      'RMSD undefined, mean absolute undefined, median +5.3 cm, MAD 2.1 cm, correlation undefined'
    )
  })
})
