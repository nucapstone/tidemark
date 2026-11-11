import { describe, expect, it } from 'vitest'

import shipped        from '../../../lib/rendered/neighbors.json' with { type: 'json' }
import { tracesAt }   from '../../../lib/shared/findings/traces.ts'
import * as neighbors from '../../../lib/shared/neighbors/neighbors.ts'

describe('the gauges `tidemark compare` sets beside a neighbor', () => {
  it('reads every side the document ships, each gauge once in the order its sides list it', () => {
    expect(neighbors.SIDES).toHaveLength(shipped.sides.length)
    expect(neighbors.STATIONS).toStrictEqual([...new Set(shipped.sides.map(side => side.station))])
  })

  it('reads one hour for each value of every column at the one gauge drawn hour by hour', () => {
    expect(Object.keys(neighbors.HOURS)).toStrictEqual([neighbors.HOURLY])
    expect(neighbors.HOURS[neighbors.HOURLY]).toHaveLength(shipped.hours[neighbors.HOURLY as keyof typeof shipped.hours].time.length)
    expect(neighbors.HOURS[neighbors.HOURLY]![0]!.level).toBe(shipped.hours[neighbors.HOURLY as keyof typeof shipped.hours].level[0])
  })

  it('counts as many hours on the one side of the hourly gauge as the document ships for it', () => {
    expect(neighbors.HOURLY_SIDE.station).toBe(neighbors.HOURLY)
    expect(neighbors.HOURS[neighbors.HOURLY]).toHaveLength(neighbors.HOURLY_SIDE.hours)
  })

  it('sets each kept pass at the hourly gauge beside the neighbor in the hour it falls in', () => {
    const crossed = neighbors.crossedAt(neighbors.HOURLY)
    const hours   = new Map(neighbors.HOURS[neighbors.HOURLY]!.map(hour => [hour.time, hour.neighbor]))
    expect(crossed.length).toBeGreaterThan(0)
    expect(crossed.filter(({ trace }) => trace.screened)).toStrictEqual([])
    expect(crossed.map(({ harbor }) => harbor)).toStrictEqual(crossed.map(({ trace }) => hours.get(trace.time.slice(0, 13))))
    expect(crossed.length).toBeLessThanOrEqual(tracesAt(neighbors.HOURLY).filter(trace => !trace.screened).length)
  })

  it('sets no pass beside a gauge whose hours the document leaves out', () => {
    expect(neighbors.crossedAt(neighbors.STATIONS.find(station => station !== neighbors.HOURLY)!)).toStrictEqual([])
  })
})
