import { describe, expect, it } from 'vitest'

import shipped      from '../../../../docs/.vitepress/lib/rendered/traces.json' with { type: 'json' }
import { STATIONS } from '../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'
import * as found   from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { GAUGES, PAIRS } from '../../../../docs/.vitepress/lib/shared/residuals/residuals.ts'

/**
 * The anchor pairs whose NAVD 88 offset the comparison trusts.
 */
const TRUSTED = PAIRS.filter(pair => pair.anchor).filter(pair => !pair.uncertain)
/**
 * Each gauge's latitude, which orders a crossing's gauges.
 */
const latitudeOf = (station: string): number => STATIONS.find(each => each.station === station)!.latitude

/**
 * Rounds a length in centimeters to its tenth.
 */
const tenths = (value: number): number => Math.round(value * 10) / 10

describe('the traces `tidemark compare` ships', () => {
  it('reads one trace for each value of every column, in centimeters', () => {
    expect(found.TRACES).toHaveLength(shipped.passes.station.length)
    expect(found.TRACES[0]!.residual).toBe(shipped.passes.residual[0])
  })

  it('reads each residual as the height less the level, to the tenth the file keeps', () => {
    expect(found.TRACES.filter(trace => !(Math.abs(trace.height - trace.level - trace.residual) <= 0.11))).toStrictEqual([])
  })

  it.for(GAUGES)('reads the offset at $station as the median the residuals table ships, to a tenth', gauge => {
    expect(Math.abs(found.offsetOf(found.tracesAt(gauge.station)) - gauge.median)).toBeLessThanOrEqual(0.11)
  })

  it.for(GAUGES)('keeps at $station as many passes as the residuals table counts', gauge => {
    expect(found.keptOf(found.tracesAt(gauge.station))).toHaveLength(gauge.passes)
  })
})

describe('the statistics the figures read', () => {
  it('takes the median absolute deviation about the median', () => {
    expect(found.spreadOf([1, 2, 3, 4, 100])).toStrictEqual({ mad: 1, median: 3 })
  })

  it('reads a perfect correlation as one and an inverted one as minus one', () => {
    expect([found.correlationOf([1, 2, 3], [2, 4, 6]), found.correlationOf([1, 2, 3], [3, 2, 1])])
      .toStrictEqual([1, -1])
  })

  it.for(['reproc', 'forward'])('reads the median anchor offset of %s passes over the anchors whose datum the comparison trusts', stream => {
    const trace = { product: 'l3', stream }
    expect(found.anchorOffsetOf(trace)).toBe(found.median(
      TRUSTED.filter(pair => `${pair.product} ${pair.stream}` === `l3 ${stream}`).map(pair => pair.median)
    ))
  })

  it('names the median anchor offset after the product and stream', () => {
    expect(found.anchorNamed({ product: 'l3', stream: 'reproc' })).toBe('Median anchor offset, Level 3 reprocessed')
  })
})

describe('the crossings', () => {
  it('keeps each pass once, its gauges from south to north, ordered by instant', () => {
    const keys = found.CROSSINGS.map(crossing => crossing.key)
    expect(new Set(keys).size).toBe(keys.length)
    const latitudes = found.CROSSINGS.map(crossing => crossing.traces.map(trace => latitudeOf(trace.station)))
    expect(latitudes).toStrictEqual(latitudes.map(each => each.toSorted((a, b) => a - b)))
    expect(found.CROSSINGS.map(crossing => crossing.time))
      .toStrictEqual(found.CROSSINGS.map(crossing => crossing.time).toSorted())
  })

  it('opens on the crossing reaching the most gauges', () => {
    expect(found.OPENS.traces.length)
      .toBe(Math.max(...found.CROSSINGS.map(crossing => crossing.traces.length)))
  })

  it('takes the offset as the median residual of the kept passes and the middle pass as the one nearest it', () => {
    const passes = [9, -2, 4, 5].map(residual => ({ residual, screened: false }))
    const kept   = [...passes, { residual: 240, screened: true }, { residual: 250, screened: true }]
    expect(found.offsetOf(passes)).toBe(4.5)
    expect(found.offsetOf(kept)).toBe(4.5)
    expect(found.keptOf(kept)).toStrictEqual([9, -2, 4, 5])
    expect(found.middleOf(kept)).toBe(2)
  })

  it('reads a pass as flying north or south from the heading the trace carries', () => {
    expect([found.headingOf({ northbound: true }), found.headingOf({ northbound: false })])
      .toStrictEqual(['north', 'south'])
  })
})

describe('the words the figures set', () => {
  it('names a gauge by the label the residuals ship for it', () => {
    expect(found.namedOf('NWLON_8418150')).toBe('Portland')
    expect(GAUGES.map(gauge => found.namedOf(gauge.station)))
      .toStrictEqual(GAUGES.map(gauge => gauge.label))
  })

  it('names a station the residuals hold no gauge for by the station itself', () => {
    expect(found.namedOf('NWLON_0000000')).toBe('NWLON_0000000')
  })

  it('names a pass by its day, its cycle and pass, and its heading, '
   + 'and keys it by its cycle and pass', () => {
    const trace = found.TRACES[0]!
    expect(found.keyOf(trace)).toBe(`${trace.cycle}/${trace.pass}`)
    expect(found.passNamed(trace))
      .toBe(`${trace.time.slice(0, 10)}, cycle ${trace.cycle}, `
          + `pass ${trace.pass}, ${found.headingOf(trace)}bound`)
  })

  it('names each product a trace came from', () => {
    expect([
      found.productOf({ product: 'l3' }),
      found.productOf({ product: 'l2' }),
      found.productOf({ product: 'x' })
    ])
      .toStrictEqual(['Level 3', 'Level 2', 'x'])
  })

  it.for(found.TRACES.slice(0, 40))('stands the pass at $station '
                                  + 'on tenths that close on its residual', trace => {
    const { heights, level, residual } = found.standsOf(trace)
    expect([heights[4] - level, residual * 10])
      .toStrictEqual([expect.closeTo(residual, 9), expect.closeTo(Math.round(trace.residual * 10), 9)])
  })

  it.for(found.TRACES.slice(0, 40))('stands the pass at $station on the ellipsoid, '
                                  + 'then the frame, then the geoid taken out', trace => {
    const [ellipsoid, frame, geoid] = [tenths(trace.ellipsoid), tenths(trace.frame), tenths(-trace.geoid)]
    expect(found.standsOf(trace).heights.slice(0, 3)).toStrictEqual(
      [ellipsoid, ellipsoid + frame, ellipsoid + frame + geoid].map(value => expect.closeTo(value, 9))
    )
  })
})
