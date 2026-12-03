import { describe, expect, it } from 'vitest'

import { OPENING, named, namedApart, reachedOf, said } from '../../../../docs/.vitepress/lib/shared/schedule/reach.ts'
import { PLACES }                                      from '../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'

describe('a place’s name kept apart from its neighbors', () => {
  it.each([
    { apart: 'Hallowell',              room: 22, station: 'USGS_tide_Hallowell_ME' },
    { apart: 'Kennebec River, Augusta', room: 40, station: 'USGS_tide_Augusta_ME'   }
  ])('names $station at $room characters as $apart', ({ apart, room, station }) => {
    const place = PLACES.find(one => one.station === station)!
    expect([namedApart(place, room), named(place, room) === apart]).toStrictEqual([apart, false])
  })
})

describe('the place the lattice opens on', () => {
  it('is the target whose one pass number crosses no anchor', () => {
    const reached = reachedOf(OPENING)
    expect([OPENING.title, reached.alone, reached.near]).toStrictEqual(['Machias', true, []])
  })

  it('says what its pass crosses and the anchors one shared pass away', () => {
    expect(said(reachedOf(OPENING))).toBe('Pass 285 crosses no anchor. One shared pass away: Bar Harbor, Cutler Farris and Eastport.')
  })
})
