import { afterAll, describe, expect, it, vi } from 'vitest'

import shipped        from '../../../../docs/.vitepress/lib/rendered/neighbors.json' with { type: 'json' }
import { tracesAt }   from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import * as neighbors from '../../../../docs/.vitepress/lib/shared/neighbors/neighbors.ts'

vi.hoisted(() => vi.resetModules())
vi.mock('../../../../docs/.vitepress/lib/shared/findings/traces.ts', async original => {
  const traces = await original<typeof import('../../../../docs/.vitepress/lib/shared/findings/traces.ts')>()
  return { ...traces, tracesAt: (station: string) => traces.tracesAt(station).with(0, { ...traces.tracesAt(station)[0]!, screened: true }) }
})

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('../../../../docs/.vitepress/lib/shared/findings/traces.ts')
  vi.resetModules()
})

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

  it('leaves out a pass the screen sets aside, though it falls in an hour both levels hold', () => {
    const [first] = tracesAt(neighbors.HOURLY)
    expect(first!.screened).toBe(true)
    expect(neighbors.HOURS[neighbors.HOURLY]!.map(hour => hour.time)).toContain(first!.time.slice(0, 13))
    expect(neighbors.crossedAt(neighbors.HOURLY).map(({ trace }) => trace.time)).not.toContain(first!.time)
  })

  it('spans each axis of the hourly gauge in whole steps of 250 cm, across every hour of the neighbor and up every hour of the gauge and every kept pass', () => {
    const hours = neighbors.HOURS[neighbors.HOURLY]!
    const { across, up } = neighbors.AXES
    const harbor = hours.map(hour => hour.neighbor)
    const brook  = [...across, ...hours.map(hour => hour.level), ...neighbors.HOURLY_CROSSED.map(({ trace }) => trace.height)]
    expect([...across, ...up].map(end => Math.abs(end % 250))).toStrictEqual([0, 0, 0, 0])
    expect(Math.min(...harbor)).toBeGreaterThanOrEqual(across[0])
    expect(Math.max(...harbor)).toBeLessThanOrEqual(across[1])
    expect(Math.min(...brook)).toBeGreaterThanOrEqual(up[0])
    expect(Math.max(...brook)).toBeLessThanOrEqual(up[1])
  })

  it('sets no pass beside a gauge whose hours the document leaves out', () => {
    expect(neighbors.crossedAt(neighbors.STATIONS.find(station => station !== neighbors.HOURLY)!)).toStrictEqual([])
  })
})
