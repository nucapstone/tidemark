import { describe, expect, it } from 'vitest'

import * as gauges from '../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found  from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'

describe('the gauges holding a pass', () => {
  it('orders every gauge holding a pass from west to east, its passes oldest first', () => {
    expect(gauges.TRACED.map(one => one.where.longitude))
      .toStrictEqual(gauges.TRACED.map(one => one.where.longitude).toSorted((a, b) => a - b))
    expect(gauges.TRACED.map(one => one.passes.map(trace => trace.time)))
      .toStrictEqual(gauges.TRACED.map(one => one.passes.map(trace => trace.time).toSorted()))
  })

  it.for(gauges.TRACED.slice(0, 6))('sets the usual residual at $station '
                                  + 'to the median of its passes', one => {
    expect([one.usual, one.name]).toStrictEqual([found.offsetOf(one.passes), found.namedOf(one.station)])
  })

  it('falls back to the gauge the figures open on for a station holding no pass', () => {
    expect(gauges.tracedOf('nowhere').station).toBe(found.OPENS_AT)
  })

  it('measures a pass from its gauge’s usual residual', () => {
    const trace = gauges.tracedOf(found.OPENS_AT).passes[0]!
    expect(gauges.departureOf(trace)).toBeCloseTo(trace.residual - gauges.tracedOf(found.OPENS_AT).usual, 9)
  })
})

describe('the pass a figure shows', () => {
  it('finds a pass by its key, and the crossing the most gauges for a key naming none', () => {
    expect([gauges.crossingOf(found.CROSSINGS[0]!.key), gauges.crossingOf('0/0')])
      .toStrictEqual([found.CROSSINGS[0], found.OPENS])
  })

  it('takes the pass named at a gauge, and the gauge’s middle pass where that pass missed it', () => {
    const one = gauges.tracedOf(found.OPENS_AT)
    expect([gauges.traceAt(one, found.keyOf(one.passes[0]!)), gauges.traceAt(one, '0/0')])
      .toStrictEqual([one.passes[0], one.passes[found.middleOf(one.passes)]])
  })

  it('keeps a crossing of three gauges or more and, '
   + 'for a smaller one, takes the nearest holding the gauge', () => {
    const small = found.CROSSINGS.find(crossing => crossing.traces.length < 3)!
    const near  = gauges.crossedOf(small, small.traces[0]!.station)
    expect([gauges.crossedOf(found.OPENS, found.OPENS_AT), near.traces.length >= 3])
      .toStrictEqual([found.OPENS, true])
    expect(near.traces.map(trace => trace.station)).toContain(small.traces[0]!.station)
  })

  it('leans each crossing of three gauges or more by the median of its gauges’ departures', () => {
    expect(gauges.LEANS.map(({ crossing }) => crossing)).toStrictEqual(gauges.CROSSED)
    expect(gauges.LEANS[0]!.lean)
      .toBeCloseTo(found.median(gauges.CROSSED[0]!.traces.map(gauges.departureOf)), 9)
  })
})

describe('what the screen and the anchors change', () => {
  it('moves each gauge by the median the screen keeps less the median of every pass, beside its shipped spread', () => {
    expect(gauges.MOVED.map(one => [one.station, one.passes, one.set, one.move])).toStrictEqual(gauges.TRACED.map(one => [
      one.station, one.passes.length, one.passes.filter(trace => trace.screened).length,
      found.offsetOf(one.passes) - found.median(one.passes.map(trace => trace.residual))
    ]))
  })

  it.for([
    { datum: null, outgrows: false, spread: 3 },
    { datum: 2, outgrows: false, spread: 3 },
    { datum: 3, outgrows: false, spread: 3 },
    { datum: 131, outgrows: true, spread: 3 }
  ])('reads a datum of $datum cm against a spread of $spread cm as outgrowing it: $outgrows', ({ datum, outgrows, spread }) => {
    expect(gauges.outgrows({ datum, spread })).toBe(outgrows)
  })
})
