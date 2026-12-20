import { describe, expect, it } from 'vitest'

import shipped          from '../../../../docs/.vitepress/lib/rendered/schedule.json' with { type: 'json' }
import { summed }       from '../../../../docs/.vitepress/lib/shared/common/columns.ts'
import * as coverage    from '../../../../docs/.vitepress/lib/shared/findings/coverage.ts'
import * as schedule    from '../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import * as found       from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { SITE_OF }      from '../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'
import { pastSchedule } from '../../common/findings/schedule.ts'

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
    expect([edges.filter(cell => cell.paired <= 0), edges.filter(cell => Math.abs(cell.km) <= schedule.SWATH.outer / 1000)])
      .toStrictEqual([[], []])
  })

  it('orders the places west to east', () => {
    const west = coverage.LANES.map(lane => lane.place.longitude)
    expect(west).toStrictEqual(west.toSorted((one, other) => one - other))
  })
})

describe('the cycles of the orbit', () => {
  it('runs from the first cycle to the last the schedule dates or any pass pairs in, each pass once', () => {
    const last = Math.max(schedule.CYCLES.at(-1)!.cycle, ...found.TRACES.map(trace => trace.cycle))
    expect([coverage.CYCLES.length, coverage.CYCLES.reduce((sum, one) => sum + one.paired, 0)])
      .toStrictEqual([last, found.TRACES.length])
  })

  it('counts every look the schedule dates, and every look it misses', () => {
    expect([coverage.CYCLES.reduce((sum, one) => sum + one.due, 0), coverage.CYCLES.reduce((sum, one) => sum + one.missing, 0)])
      .toStrictEqual([LOOKED.length, LOOKED.filter(look => !look.seen).length])
  })

  it('dates a cycle past the schedule one orbit after the one before it', async () => {
    const starts = summed(shipped.cycles.start)
    const cut    = await pastSchedule(
      () => import('../../../../docs/.vitepress/lib/shared/findings/coverage.ts')
    )
    const [last, past] = cut.CYCLES.slice(cut.SCHEDULED - 1, cut.SCHEDULED + 1)
    expect(past!.start).toBe(last!.start + (starts.at(-1)! - starts[0]!) / (starts.length - 1))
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

/**
 * Every look the shipped schedule dates, under the station it is due at.
 */
const LOOKED = schedule.LOOKS
/**
 * Every pass the screen keeps, under its station, its cycle, and its pass.
 */
const KEPT = new Set(found.TRACES.filter(trace => !trace.screened).map(trace => `${trace.station} ${trace.cycle} ${trace.pass}`))
/**
 * The earliest pass pairing at any sensor standing at `place`, or nothing
 * where none pairs there.
 */
function firstAt(place: schedule.Place): number | null {
  const stations = new Set((SITE_OF.get(place.station) ?? []).map(one => one.station))
  const times    = found.TRACES.filter(trace => stations.has(trace.station)).map(trace => Date.parse(trace.time))
  return times.length > 0 ? Math.min(...times) : null
}

describe('the fate of every look due', () => {
  it('counts every look the schedule dates once, the looks it lacks as missing', () => {
    expect([coverage.DUE, coverage.FATE_TOTALS.missing]).toStrictEqual([LOOKED.length, LOOKED.filter(look => !look.seen).length])
  })

  it('keeps a look only where a pass the screen keeps pairs on its cycle and its pass at its station', () => {
    const kept = LOOKED.filter(look => look.seen).filter(look => KEPT.has(`${look.station} ${schedule.cycleOf(look.time)} ${look.pass_number}`))
    expect(coverage.FATE_TOTALS.kept).toBe(kept.length)
  })

  it('splits the held looks at a station with a pair by whether each comes before that station’s first pair', () => {
    const paired = new Set(found.TRACES.map(trace => `${trace.station} ${trace.cycle} ${trace.pass}`))
    const firsts = Map.groupBy(found.TRACES, trace => trace.station)
    const held   = LOOKED.filter(look => look.seen).filter(look => firsts.has(look.station))
      .filter(look => !paired.has(`${look.station} ${schedule.cycleOf(look.time)} ${look.pass_number}`))
    const before = held.filter(look => look.time < Math.min(...firsts.get(look.station)!.map(trace => Date.parse(trace.time))))
    expect([coverage.FATE_TOTALS.before, coverage.FATE_TOTALS.unpaired]).toStrictEqual([1159, 744])
    expect([before.length, held.length - before.length]).toStrictEqual([coverage.FATE_TOTALS.before, coverage.FATE_TOTALS.unpaired])
  })

  it('draws a square for every ten looks due, the fates’ squares summing to the rounded whole', () => {
    expect(coverage.FATES.reduce((total, fate) => total + coverage.SQUARES[fate], 0)).toBe(Math.round(coverage.DUE / 10))
  })

  it('sets every held look at a place no pass pairs at as never compared', () => {
    const never = coverage.FATED.filter(row => row.first === null)
    expect([never.length > 0, never.filter(row => row.fates.kept + row.fates.screened + row.fates.before + row.fates.unpaired !== 0)])
      .toStrictEqual([true, []])
  })

  it('dates each place’s first pair at the earliest pass pairing at any of its sensors', () => {
    expect(coverage.FATED.map(row => row.first)).toStrictEqual(coverage.FATED.map(row => firstAt(row.place)))
  })

  it('orders the places west to east, each holding a look', () => {
    const west = coverage.FATED.map(row => row.place.longitude)
    expect([west, coverage.FATED.filter(row => coverage.FATES.every(fate => row.fates[fate] === 0))])
      .toStrictEqual([west.toSorted((one, other) => one - other), []])
  })
})
