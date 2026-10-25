// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { defineComponent }  from 'vue'

import { PLATE }                          from '../../../../../lib/shared/schedule/ring.ts'
import { SCHEDULE }                       from '../../../../../lib/shared/schedule/schemas.ts'
import * as schedule                      from '../../../../../lib/shared/schedule/schedule.ts'
import * as svg                           from '../../../../../lib/shared/drawing/svg.ts'
import { AT, halo, nameTag }              from '../../../../../theme/components/schedule/ring/pointing.ts'
import { HOME, type View, mapped, viewOf } from '../../../../../theme/components/schedule/ring/view.ts'
import { test }                           from '../../../../common/harness/mounting.ts'

const PORTLAND = schedule.placeOf('NWLON_8418150')

/**
 * The card for `station`, mounted on its own.
 */
const tagged = (station: string, under?: string, view: View = HOME) =>
  mount(defineComponent({ render: () => nameTag('tm-ring-hover', station, view, under) })).get<HTMLElement>('.tm-ring-tag')

describe('naming a place on the plate', () => {
  test.for(schedule.PLACES.map(place => [
    place.title, place.station, ['tm-ring-tag-left', 'tm-ring-tag-right'][Number(AT.get(place.station)![0] < PLATE.width / 2)]!
  ] as const))('stands the card for %s on the side of its dot with more of the plate', ([, station, side]) => {
    expect(tagged(station).classes()).toContain(side)
  })

  test('sets the card where a nearer view carries the place', () => {
    const view   = viewOf(AT.get(PORTLAND.station)!)
    const [x, y] = mapped(view, AT.get(PORTLAND.station)!)
    const style  = tagged(PORTLAND.station, undefined, view).element.style
    expect([style.getPropertyValue('--tm-ring-x'), style.getPropertyValue('--tm-ring-y')])
      .toStrictEqual([`${svg.fixed(x / PLATE.width * 100, 2)}%`, `${svg.fixed(y / PLATE.height * 100, 2)}%`])
  })

  test('sets the line it is given beneath the title, and none where it is given none', () => {
    const lines = (under?: string) => tagged(PORTLAND.station, under).findAll('span').map(one => one.text())
    expect([lines('3.80 passes a cycle'), lines()])
      .toStrictEqual([[PORTLAND.title, '3.80 passes a cycle'], [PORTLAND.title]])
  })

  test.each([
    { across: 0.4, kind: 'tm-ring-tag-low' },
    { across: -0.4, kind: 'tm-ring-tag-high' }
  ])('shifts the card away from the plate’s edge where a view carries the dot near it ($kind)', ({ across, kind }) => {
    const [x, y] = AT.get(PORTLAND.station)!
    expect(tagged(PORTLAND.station, undefined, { cx: x, cy: y + across * PLATE.height, k: 1 }).classes()).toContain(kind)
  })

  test('rings the place where the view carries it', () => {
    const view   = viewOf(AT.get(PORTLAND.station)!)
    const [x, y] = mapped(view, AT.get(PORTLAND.station)!)
    const ring   = mount(defineComponent({ render: () => halo('tm-ring-ghost', PORTLAND.station, view) })).get('circle')
    expect([ring.attributes('cx'), ring.attributes('cy'), Number(ring.attributes('r'))])
      .toStrictEqual([svg.fmt(x), svg.fmt(y), SCHEDULE.ring.halo])
  })
})

describe('seeing a place up close', () => {
  test.for(schedule.PLACES.map(place => [place.title, place] as const))(
    'keeps the whole ring around %s in view, the coast drawn past the plate filling it', ([, place]) => {
      const view   = viewOf(AT.get(place.station)!)
      const [x, y] = mapped(view, AT.get(place.station)!)
      const r      = PLATE.reach(place.latitude, schedule.SWATH.outer) * view.k
      expect([x - r, y - r, PLATE.width - x - r, PLATE.height - y - r].every(room => room >= 0)).toBe(true)
    })
})
