import { describe, expect, it } from 'vitest'

import * as calendar from '../../../../docs/.vitepress/lib/shared/schedule/calendar.ts'
import * as dates    from '../../../../docs/.vitepress/lib/shared/common/dates.ts'
import { SCHEDULE }  from '../../../../docs/.vitepress/lib/shared/schedule/schemas.ts'
import * as schedule from '../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'

const PORTLAND   = schedule.placeOf('NWLON_8418150')
const STONINGTON = schedule.PLACES.find(place => place.name.startsWith('Stonington'))!

/**
 * A look at `time`, held or lacked, standing in for one the schedule carries.
 */
const looked = (time: number, seen = false): schedule.Look => ({ pass_number: 7, seen, time })

/**
 * A place where the fetched passes lack `lacked` of the looks due, standing in
 * for one the schedule carries.
 */
const lacking = (lacked: number): schedule.Place => ({
  ...PORTLAND,
  looks: [
    looked(schedule.BOUNDS[0], true),
    ...Array.from({ length: lacked }, (_, at) => looked(schedule.BOUNDS[0] + at))
  ]
})

describe('the weeks the calendar draws', () => {
  const first = calendar.sundayOf(schedule.CYCLES[10]!.start)
  const weeks = calendar.weeksFrom(first)
  const days  = weeks.flatMap(week => week.days)

  it('draws the weeks the tuning names, seven days each, from a Sunday', () => {
    expect(weeks).toHaveLength(SCHEDULE.calendar.weeks)
    expect(days).toHaveLength(SCHEDULE.calendar.weeks * 7)
    expect(new Date(first).getUTCDay()).toBe(0)
    expect(days.map(day => day.date)).toStrictEqual(days.map((_, at) => first + at * dates.DAY))
  })

  it('names the month on the first day it draws and on the first of every month', () => {
    const named = days.filter(day => day.named)
    expect(named[0]).toBe(days[0])
    expect(named.slice(1).filter(day => !day.key.endsWith('-01'))).toStrictEqual([])
    expect(named.filter(day => !/^[A-Z][a-z]{2} \d+$/u.test(day.label))).toStrictEqual([])
  })

  it('marks the day each cycle opens, and tints every other cycle', () => {
    const opens = days.filter(day => day.opens)
    expect(opens.map(day => day.cycle)).toContain(11)
    expect(days.filter(day => day.odd !== (Number(day.cycle) % 2 === 1))).toStrictEqual([])
  })

  it('names the year beside the week a new year opens in, and beside no other', () => {
    const turning = calendar.weeksFrom(calendar.sundayOf(Date.UTC(2024, 11, 20)))
    expect(turning.filter(week => week.turn !== undefined).map(week => week.turn)).toStrictEqual([2025])
  })

  it('fades the days before the span opens, which fall in no cycle', () => {
    const opening = calendar.weeksFrom(calendar.sundayOf(schedule.BOUNDS[0]) - 7 * dates.DAY)
    const before  = opening[0]!.days
    expect(before.filter(day => !day.out)).toStrictEqual([])
    expect(before[0]!.cycle).toBeUndefined()
  })
})

describe('the window', () => {
  const from = schedule.BOUNDS[0] + 70 * dates.DAY
  const rest = calendar.windowAt(from)
  const half = calendar.windowAt(from, from - 3.5 * dates.DAY)

  it('shows the weeks the calendar holds at rest, with nothing left to slide', () => {
    expect([rest.slid, rest.weeks.length]).toStrictEqual([0, SCHEDULE.calendar.weeks])
  })

  it('slides by the share of a week still to glide, drawing one more week to slide in', () => {
    expect([half.slid, half.weeks.length, half.weeks[1]!.days[0]!.date])
      .toStrictEqual([0.5, SCHEDULE.calendar.weeks + 1, rest.weeks[0]!.days[0]!.date])
  })
})

describe('the strip of the whole span', () => {
  it('lays the span from 0 at its first look to 1 at its last, and reads a share back as an instant', () => {
    expect(calendar.along(schedule.BOUNDS[0])).toBe(0)
    expect(calendar.along(schedule.BOUNDS[1])).toBe(1)
    const [first, last] = schedule.BOUNDS
    expect(calendar.at(0.25)).toBeCloseTo(first + 0.25 * (last - first))
  })

  it('rings the looks the fetched passes lack, sharing a ring where they fall close, and leaves out the ones it holds', () => {
    const span   = schedule.BOUNDS[1] - schedule.BOUNDS[0]
    const ringed = calendar.ringed([
      looked(schedule.BOUNDS[0]),
      looked(schedule.BOUNDS[0] + span * SCHEDULE.calendar.merge / 2),
      looked(schedule.BOUNDS[0] + span / 2),
      looked(schedule.BOUNDS[0] + span / 3, true)
    ])
    expect(ringed.map(ring => ring.looks.length)).toStrictEqual([2, 1])
    expect(ringed[0]!.at).toBeCloseTo(SCHEDULE.calendar.merge / 4)
  })

  it('files every look under the day it falls on at the gauges', () => {
    const late = looked(Date.UTC(2024, 0, 2, 3))
    expect([...calendar.byDay([late]).keys()]).toStrictEqual(['2024-01-01'])
  })
})

describe('where the calendar opens', () => {
  it('opens on the window with a place’s latest missing look in its middle week', () => {
    const missed = PORTLAND.looks.findLast(look => !look.seen)!
    const opens  = calendar.homeOf(PORTLAND)
    const middle = calendar.weeksFrom(opens)[Math.floor(SCHEDULE.calendar.weeks / 2)]!
    expect(middle.days.map(day => day.key)).toContain(schedule.dayOf(missed.time))
  })

  it('opens on the span’s last weeks for a place where the fetched passes lack no look', () => {
    const opens = calendar.homeOf({ ...PORTLAND, looks: PORTLAND.looks.filter(look => look.seen) })
    const last  = calendar.weeksFrom(opens).at(-1)!
    expect(last.days.map(day => day.key)).toContain(schedule.dayOf(schedule.BOUNDS[1]))
  })
})

describe('the axis across the swath', () => {
  it('sets each pass where the gauge sits across it, from 0 at the far left edge to 1 at the far right', () => {
    const spots = calendar.spotted(PORTLAND.sides, 600)
    expect(spots.map(spot => spot.at))
      .toStrictEqual(spots.map(spot => expect.closeTo((spot.side.cross_track_distance / schedule.SWATH.outer + 1) / 2)))
  })

  it('sets a chip on the second lane where it would overlap one already set', () => {
    const [one] = PORTLAND.sides
    const near  = { ...one!, cross_track_distance: one!.cross_track_distance + 1 }
    expect(calendar.spotted([one!, near], 600).map(spot => spot.lane)).toStrictEqual([0, 1])
    expect(calendar.spotted([one!, near, near], 600).map(spot => spot.lane)).toStrictEqual([0, 1, 1])
  })
})

describe('what the well under the calendar says', () => {
  it.each([
    { lacked: 0, tail: 'a cycle.' },
    { lacked: 1, tail: 'find the one missing.' },
    { lacked: 3, tail: 'find one of the 3 missing.' }
  ])('counts the looks held, and asks for a ring where $lacked are missing', ({ lacked, tail }) => {
    const said = calendar.resting(lacking(lacked))
    expect(said).toMatch(/^The fetched passes hold 1 of the \d+ looks due, \d+\.\d{2} a cycle\./u)
    expect(said.endsWith(tail)).toBe(true)
  })

  it('tells of a pass covering the gauge how many of its looks the fetched passes hold', () => {
    const side = STONINGTON.sides.find(one => schedule.covering(one))!
    const held = STONINGTON.looks
      .filter(look => look.pass_number === side.pass_number)
      .filter(look => look.seen)
    const said = calendar.passSaid(STONINGTON, side)
    expect(said.endsWith(`the fetched passes hold ${held.length} of its looks.`)).toBe(true)
  })

  it('tells of a pass leaving the gauge in its gap that it gives no look', () => {
    const side = STONINGTON.sides.find(one => !schedule.covering(one))!
    expect(calendar.passSaid(STONINGTON, side)).toMatch(/^Pass \d+ flies (north|south) with the gauge \d+\.\d km to the (left|right) of its track, inside the gap, so it gives the gauge no look\.$/u)
  })
})
