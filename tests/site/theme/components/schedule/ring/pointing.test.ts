// @vitest-environment happy-dom
import * as svg             from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { defineComponent }  from 'vue'

import { PLATE }                           from '../../../../../../docs/.vitepress/lib/shared/schedule/ring.ts'
import { SCHEDULE }                        from '../../../../../../docs/.vitepress/lib/shared/schedule/schemas.ts'
import * as schedule                       from '../../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { AT, cardAt, halo, nameTag }       from '../../../../../../docs/.vitepress/theme/components/schedule/ring/pointing.tsx'
import { HOME, type View, mapped, viewOf } from '../../../../../../docs/.vitepress/theme/components/schedule/ring/view.ts'
import { test }                            from '../../../../common/harness/mounting.ts'

const PORTLAND = schedule.placeOf('NWLON_8418150')

/**
 * The card for `station`, mounted on its own.
 */
const tagged = (station: string, under?: string, view: View = HOME) =>
  mount(defineComponent({ render: () => nameTag('hover', station, view, under) })).get<HTMLElement>('[data-tag]')

describe('naming a place on the plate', () => {
  test.for(schedule.PLACES.map(place => [
    place.title, place.station, ['left', 'right'][Number(AT.get(place.station)![0] < PLATE.width / 2)]!
  ] as const))('stands the card for %s on the side of its dot with more of the plate', ([, station, side]) => {
    expect(tagged(station).attributes('data-side')).toBe(side)
  })

  test('sets the card where a nearer view carries the place', () => {
    const view   = viewOf(AT.get(PORTLAND.station)!)
    const [x, y] = mapped(view, AT.get(PORTLAND.station)!)
    const style  = tagged(PORTLAND.station, undefined, view).element.style
    expect([`${style.left}${style.right}`, style.top]).toStrictEqual([
      expect.stringContaining(`${svg.percent(x / PLATE.width)} + var(--tm-space-14))`),
      svg.percent(y / PLATE.height)
    ])
  })

  test('sets the line it is given beneath the title, and none where it is given none', () => {
    const lines = (under?: string) => tagged(PORTLAND.station, under).findAll('span').map(one => one.text())
    expect([lines('3.80 passes a cycle'), lines()])
      .toStrictEqual([[PORTLAND.title, '3.80 passes a cycle'], [PORTLAND.title]])
  })

  test.each([
    { across: 0.4, kind: 'translateY(calc(-1 * var(--tm-space-10)))' },
    { across: -0.4, kind: 'translateY(calc(var(--tm-space-10) - 100%))' }
  ])('shifts the card away from the plate’s edge where a view carries the dot near it ($kind)', ({ across, kind }) => {
    const [x, y] = AT.get(PORTLAND.station)!
    expect(tagged(PORTLAND.station, undefined, { cx: x, cy: y + across * PLATE.height, k: 1 }).element.style.transform).toBe(kind)
  })

  test('stops a card on the network view short of the key’s inset and marks, right of its dot alone', () => {
    const [x, y] = AT.get(PORTLAND.station)!
    expect([cardAt([x, y], true, true).maxWidth, cardAt([x, y], true).maxWidth, cardAt([x, y], false, true).maxWidth])
      .toStrictEqual([
        expect.stringContaining('var(--tm-ring-key) - var(--tm-key-mark)'),
        expect.not.stringContaining('--tm-key-mark'),
        expect.not.stringContaining('--tm-key-mark')
      ])
  })

  test('rings the place where the view carries it', () => {
    const view   = viewOf(AT.get(PORTLAND.station)!)
    const [x, y] = mapped(view, AT.get(PORTLAND.station)!)
    const ring   = mount(defineComponent({ render: () => halo('ghost', PORTLAND.station, view, false) })).get('circle')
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
      expect([x - r, y - r, PLATE.width - x - r, PLATE.height - y - r].filter(room => !(room >= 0))).toStrictEqual([])
    })
})
