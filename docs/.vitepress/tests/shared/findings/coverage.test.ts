import { describe, expect, it } from 'vitest'

import shipped        from '../../../lib/rendered/schedule.json' with { type: 'json' }
import * as coverage from '../../../lib/shared/findings/coverage.ts'
import * as schedule from '../../../lib/shared/schedule/schedule.ts'
import * as found    from '../../../lib/shared/findings/traces.ts'

/**
 * Every place beside each pass whose nadir track the schedule measures it
 * from.
 */
const SIDED = schedule.PLACES.flatMap(place => place.sides.map(side => ({ place, side })))

describe('the passes reaching each place', () => {
  it('measures a place off a pass’s track within a kilometer of the schedule, on the same side', () => {
    const off = SIDED.map(({ place, side }) => Math.abs(coverage.offTrack(place, side.pass_number) - side.cross_track_distance / 1000))
    expect(Math.max(...off)).toBeLessThan(1)
  })

  it('counts every pair the comparison holds once, at the place its station stands', () => {
    const cells = coverage.LANES.flatMap(lane => lane.cells)
    expect([cells.reduce((sum, cell) => sum + cell.paired, 0), cells.reduce((sum, cell) => sum + cell.kept, 0)])
      .toStrictEqual([found.TRACES.length, found.keptOf(found.TRACES).length])
  })

  it.each([
    { from: 0,                               to: schedule.SWATH.inner / 1000, zone: 'gap'   },
    { from: schedule.SWATH.inner / 1000, to: schedule.SWATH.outer / 1000, zone: 'swath' },
    { from: schedule.SWATH.outer / 1000, to: Infinity,                    zone: 'edge'  }
  ])('sets a place in the $zone where it sits $from to $to km off the track', ({ from, to, zone }) => {
    const off = coverage.LANES.flatMap(lane => lane.cells).filter(cell => cell.zone === zone).map(cell => Math.abs(cell.km))
    expect([off.length > 0, Math.min(...off) >= from, Math.max(...off) <= to]).toStrictEqual([true, true, true])
  })

  it('sets a pass pairing past the 60 km the schedule measures past the swath’s edge', () => {
    const edges = coverage.LANES.flatMap(lane => lane.cells).filter(cell => cell.zone === 'edge')
    expect([edges.every(cell => cell.paired > 0), edges.every(cell => Math.abs(cell.km) > schedule.SWATH.outer / 1000)])
      .toStrictEqual([true, true])
  })

  it('orders the places west to east', () => {
    const west = coverage.LANES.map(lane => lane.place.longitude)
    expect(west).toStrictEqual(west.toSorted((one, other) => one - other))
  })
})

describe('the cycles of the orbit', () => {
  it('runs from the first cycle to the last any pass pairs in, each pass once', () => {
    expect([coverage.CYCLES.length, coverage.CYCLES.reduce((sum, one) => sum + one.paired, 0)])
      .toStrictEqual([Math.max(...found.TRACES.map(trace => trace.cycle)), found.TRACES.length])
  })

  it('counts every look the schedule dates, and every look it misses', () => {
    const looks = shipped.gauges.flatMap(gauge => gauge.looks)
    expect([coverage.CYCLES.reduce((sum, one) => sum + one.due, 0), coverage.CYCLES.reduce((sum, one) => sum + one.missing, 0)])
      .toStrictEqual([looks.length, looks.filter(look => !look.seen).length])
  })

  it('dates a cycle past the schedule one orbit after the one before it', () => {
    const [last, past] = coverage.CYCLES.slice(coverage.SCHEDULED - 1, coverage.SCHEDULED + 1)
    const [first, final] = [shipped.cycles[0]!, shipped.cycles.at(-1)!]
    expect(past!.start - last!.start).toBe((final.start - first.start) / (shipped.cycles.length - 1))
  })

  it('marks as paired in each cycle every gauge a pass the screen keeps pairs at', () => {
    const counts = coverage.CYCLES.map(one => [
      one.gauges.filter(gauge => gauge.state === 'paired').length,
      new Set(found.TRACES.filter(trace => trace.cycle === one.cycle).filter(trace => !trace.screened).map(trace => trace.station)).size
    ])
    expect(counts.filter(([marked, kept]) => marked !== kept)).toStrictEqual([])
  })

  it('marks a gauge paired in a cycle only where a pass the screen keeps pairs there', () => {
    const one = coverage.CYCLES.find(each => each.paired > 0)!
    expect(one.gauges.filter(gauge => gauge.state === 'paired').length).toBeLessThanOrEqual(one.stations)
  })
})
