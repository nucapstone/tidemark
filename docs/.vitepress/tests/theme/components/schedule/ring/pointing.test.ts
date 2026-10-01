// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { defineComponent }  from 'vue'

import { PLATE }     from '../../../../../lib/shared/schedule/ring.ts'
import { SCHEDULE }  from '../../../../../lib/shared/schedule/schemas.ts'
import * as schedule from '../../../../../lib/shared/schedule/schedule.ts'
import { nameTag }   from '../../../../../theme/components/schedule/ring/pointing.ts'
import { test }      from '../../../../common/mounting.ts'

/**
 * The tag for `station`, mounted on its own.
 */
const tagged = (station: string, under?: string) =>
  mount(defineComponent({ render: () => nameTag('tm-ring-hover', station, under) }))

describe('naming a place on the plate', () => {
  test.for(schedule.PLACES.map(place => [place.title, place] as const))(
    'keeps the title of %s and its passes per cycle inside the plate', ([, place]) => {
      const under  = schedule.passesPerCycle(place)
      const text   = tagged(place.station, under).get('text')
      const x      = Number(text.attributes('x'))
      const across = Math.max(place.title.length, under.length) * SCHEDULE.ring.glyph
      const anchor = text.attributes('text-anchor') as 'end' | 'start'
      const runs   = { end: [x - across, x], start: [x, x + across] }[anchor]
      expect([runs[0]! >= 0, runs[1]! <= PLATE.width]).toStrictEqual([true, true])
    })

  test('sets a short title on the right of a dot near the plate’s edge, where its letters fit', () => {
    expect(tagged('Hohonu_tide_Machias_radar').get('text').attributes('text-anchor')).toBe('start')
  })

  test('stands the second line one line beneath the title', () => {
    const [title, under] = tagged(schedule.PLACES[0]!.station, '3.80 passes a cycle').findAll('text')
    expect(Number(under!.attributes('y')) - Number(title!.attributes('y'))).toBe(SCHEDULE.ring.line)
  })

  test('sets the line it is given beneath the title, and none where it is given none', () => {
    const lines = (under?: string) =>
      tagged(schedule.PLACES[0]!.station, under).findAll('text').map(one => one.text())
    expect([lines('3.80 passes a cycle'), lines()])
      .toStrictEqual([[schedule.PLACES[0]!.title, '3.80 passes a cycle'], [schedule.PLACES[0]!.title]])
  })
})
