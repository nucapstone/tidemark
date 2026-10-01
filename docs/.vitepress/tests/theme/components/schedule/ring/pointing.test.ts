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
  test.for(schedule.PLACES.map(place => [place.title, place] as const))('keeps the title of %s inside the plate', ([, place]) => {
    const text   = tagged(place.station).get('text')
    const x      = Number(text.attributes('x'))
    const across = place.title.length * SCHEDULE.ring.glyph
    const runs   = { end: [x - across, x], start: [x, x + across] }[text.attributes('text-anchor') as 'end' | 'start']
    expect([runs[0]! >= 0, runs[1]! <= PLATE.width]).toStrictEqual([true, true])
  })

  test('sets the line it is given beneath the title, and none where it is given none', () => {
    const lines = (under?: string) => tagged(schedule.PLACES[0]!.station, under).findAll('text').map(one => one.text())
    expect([lines('3.80 passes a cycle'), lines()])
      .toStrictEqual([[schedule.PLACES[0]!.title, '3.80 passes a cycle'], [schedule.PLACES[0]!.title]])
  })
})
