import { describe, expect, it } from 'vitest'

import * as gauges   from '../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'
import * as schedule from '../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import shipped       from '../../../../docs/.vitepress/lib/rendered/schedule.json' with { type: 'json' }

const MACHIAS = 'Hohonu_tide_Machias_radar'

/**
 * Every outline point's longitude, or its latitude, across the half swaths.
 */
const along = (axis: 0 | 1): number[] => schedule.SWATHS.flat().map(point => point[axis])

/**
 * A place with the sides given, standing in for one the schedule carries, so a
 * sentence can be read off each mix of passes.
 */
const posed = (...halves: (string | null)[]): schedule.Place => ({
  ...schedule.placeOf(MACHIAS),
  name  : 'Posed',
  sides : halves.map((half, at) => ({ cross_track_distance: 20_000, half_swath: half, pass_number: at + 1 }))
})

describe('what the schedule holds for each gauge', () => {
  const held = [...schedule.SCHEDULE.values()]

  it('gives every gauge the counts hold its own looks in the order they fall, and every look to one gauge', () => {
    const timed = (gauge: (typeof held)[number]): number[] => gauge.looks.map(look => look.time)
    expect([held.flatMap(gauge => gauge.looks).length, held.map(timed), held.map(gauge => gauge.looks)]).toStrictEqual([
      schedule.LOOKS.length,
      held.map(gauge => timed(gauge).toSorted((one, other) => one - other)),
      held.map(gauge => schedule.LOOKS.filter(row => row.station === gauge.station))
    ])
  })

  it('gives a gauge with no look in the file an empty list of looks', () => {
    const looked = new Set(shipped.looks.station)
    const unseen = held.filter(gauge => !looked.has(gauge.station))
    expect([unseen.length > 0, unseen.filter(gauge => gauge.looks.length > 0)]).toStrictEqual([true, []])
  })

  it('keeps every gauge the counts hold, in their order, with every side of every pass near it', () => {
    expect(held.map(gauge => gauge.station)).toStrictEqual(shipped.counts.station)
    expect(held.flatMap(gauge => gauge.distances)).toHaveLength(shipped.distances.station.length)
  })
})

describe('the half swaths the schedule outlines', () => {
  it('outlines both half swaths of each pass that covers a place', () => {
    const covering = new Set(schedule.PLACES.flatMap(place => place.numbers))
    expect(schedule.SWATHS).toHaveLength(2 * covering.size)
  })

  it.each([...schedule.HALVES])('sets pass %i’s two halves either side of its track', (number, halves) => {
    const { track }  = schedule.PASSES.get(number)!
    const [from, to] = [track[0]!, track.at(-1)!]
    const side       = ([x, y]: readonly [number, number]): number =>
      Math.sign((to[0] - from[0]) * (y - from[1]) - (to[1] - from[1]) * (x - from[0]))
    expect(halves.map(outline => side(outline[0]!)).toSorted()).toStrictEqual([-1, 1])
  })

  it('runs each outline as longitude and latitude pairs over the Gulf of Maine', () => {
    expect(Math.min(...along(0))).toBeGreaterThan(-73)
    expect(Math.max(...along(0))).toBeLessThan(-64)
    expect(Math.min(...along(1))).toBeGreaterThan(41)
    expect(Math.max(...along(1))).toBeLessThan(47)
  })
})

describe('how often a place is covered', () => {
  it('gives the passes a cycle to the hundredth', () => {
    expect(schedule.passesPerCycle(schedule.placeOf(MACHIAS))).toMatch(/^\d\.\d{2} passes a cycle$/u)
  })
})

describe('the places the schedule draws', () => {
  it('holds each place the catalog names once, from west to east', () => {
    const longitudes = schedule.PLACES.map(place => place.longitude)
    expect(schedule.PLACES).toHaveLength(gauges.sites().length)
    expect(longitudes).toStrictEqual(longitudes.toSorted((one, other) => one - other))
  })

  it('names a place without the state and splits it at its first comma into a title and a town', () => {
    const place = schedule.PLACES.find(one => one.name.startsWith('Port Clyde'))!
    expect([place.name, place.title, place.locality])
      .toStrictEqual(['Port Clyde, St. George', 'Port Clyde', 'St. George'])
    expect(schedule.placeOf('NWLON_8418150').locality).toBeNull()
  })

  it.for(schedule.PLACES)('lists the passes covering $name before those leaving it in the gap, each nearest the track first', place => {
    const covered = place.sides.map(side => schedule.covering(side))
    const reach   = (covering: boolean): number[] => place.sides
      .filter(side => schedule.covering(side) === covering)
      .map(side => Math.abs(side.cross_track_distance))
    expect([covered, reach(true), reach(false)]).toStrictEqual([
      covered.toSorted((one, other) => Number(other) - Number(one)),
      reach(true).toSorted((one, other) => one - other),
      reach(false).toSorted((one, other) => one - other)
    ])
  })

  it('files a key the catalog lacks under the first place, so a stale key still draws a place', () => {
    expect(schedule.placeOf('no such gauge')).toBe(schedule.PLACES[0])
  })

  it('bounds the span by the first and the last look due anywhere', () => {
    const times = schedule.PLACES.flatMap(place => place.looks.map(look => look.time))
    expect(schedule.BOUNDS).toStrictEqual([Math.min(...times), Math.max(...times)])
  })
})

describe('the menu’s gatherings', () => {
  it('gathers every place under the count of passes covering it, the most first', () => {
    const gathered = schedule.gathered()
    const counts   = gathered.map(group => group.places[0]!.numbers.length)
    expect(gathered.flatMap(group => group.places)).toHaveLength(schedule.PLACES.length)
    expect(counts).toStrictEqual(counts.toSorted((one, other) => other - one))
    expect(gathered.map(group => group.label)).toContain('Covered by 1 pass')
    expect(gathered.at(-1)!.label).toBe('Covered by no pass')
  })

  it('leaves out the places no pass covers where asked to', () => {
    const offered = schedule.gathered(true).flatMap(group => group.places)
    expect(offered.filter(place => place.numbers.length === 0)).toStrictEqual([])
  })
})

describe('the words the widgets read', () => {
  it.each([
    { halves: ['left', 'right'], said: 'Posed sits inside the swath of 2 passes.' },
    {
      halves : ['left', null],
      said   : 'Posed sits inside the swath of one pass and in the gap of one pass.'
    },
    { halves: [null, null],      said: 'Posed sits in the gap of 2 passes, so no pass covers it.' }
  ])('says of a place with sides $halves that $said', ({ halves, said }) => {
    expect(schedule.sitting(posed(...halves))).toBe(said)
  })

  it('dates a look the fetched passes hold to the minute and one they lack to the day, both at the gauges', () => {
    expect(schedule.lookSaid({ pass_number: 270, seen: true, time: Date.UTC(2023, 6, 30, 20, 26) }))
      .toBe('Pass 270 came over Sun, Jul 30, 2023 at 4:26 PM EDT.')
    expect(schedule.lookSaid({ pass_number: 313, seen: false, time: Date.UTC(2024, 0, 2, 3) }))
      .toBe('Pass 313 was due Mon, Jan 1, 2024. The fetched passes hold no look from it.')
  })

  it('writes a side’s distance in kilometers to one place, on the side the sign names', () => {
    const side = { cross_track_distance: -16_139.04, half_swath: 'left', pass_number: 270 }
    expect([schedule.kilometers(side), schedule.sideOf(side)]).toStrictEqual(['16.1', 'left'])
    expect(schedule.sideOf({ ...side, cross_track_distance: 1 })).toBe('right')
  })

  it('names the span each half swath covers in kilometers', () => {
    expect(schedule.SPAN).toBe('10 to 60 km')
  })

  it('reads a pass as northbound where its heading points north of east and west', () => {
    const pass = schedule.PASSES.values().next().value!
    expect(schedule.northbound({ ...pass, heading: 14 })).toBe(true)
    expect(schedule.northbound({ ...pass, heading: 194 })).toBe(false)
  })
})

describe('the cycles the fetched passes span', () => {
  it('places an instant in the last cycle to begin at or before it, and none before the first', () => {
    const [first, second] = schedule.CYCLES
    expect(schedule.cycleOf(second!.start - 1)).toBe(first!.cycle)
    expect(schedule.cycleOf(second!.start)).toBe(second!.cycle)
    expect(schedule.cycleOf(first!.start - 1)).toBeUndefined()
  })

  it('dates an instant by the day it falls on at the gauges', () => {
    expect(schedule.dayOf(Date.UTC(2024, 0, 2, 3))).toBe('2024-01-01')
  })
})
