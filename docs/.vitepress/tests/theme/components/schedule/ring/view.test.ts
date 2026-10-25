// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { PLATE }                from '../../../../../lib/shared/schedule/ring.ts'
import { SCHEDULE }             from '../../../../../lib/shared/schedule/schemas.ts'
import * as schedule            from '../../../../../lib/shared/schedule/schedule.ts'
import { DURATIONS }            from '../../../../../lib/shared/drawing/timing.ts'
import { RingMap }              from '../../../../../theme/components/schedule/ring/map.ts'
import { Menu }                 from '../../../../../theme/controls/menu.ts'
import { after, asking, test }  from '../../../../common/harness/mounting.ts'
import { glided, ringed, seen } from '../../../../common/schedule/ring.ts'

const PORTLAND = schedule.placeOf('NWLON_8418150')

describe('drawing in to a place', () => {
  test('zooms in on the place picked, each mark keeping its own size where the place now stands', async () => {
    const { map } = await ringed(PORTLAND.station)
    const [x, y, k] = seen(map)
    const [px, py] = PLATE.place(PORTLAND)
    const picked   = map.get('.tm-ring-picked')
    expect(k).toBe(SCHEDULE.ring.zoom)
    expect([Number(picked.attributes('cx')), Number(picked.attributes('cy'))])
      .toStrictEqual([px * k! + x!, py * k! + y!].map(value => Number(value.toFixed(1))))
    expect(Number(picked.attributes('r'))).toBe(SCHEDULE.ring.dot)
  })

  test('glides there along the site’s curve rather than landing at once', async () => {
    const map = mount(RingMap)
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    const scale = () => seen(map)[2]!
    expect(scale()).toBe(1)
    await glided(DURATIONS.zoom / 2)
    expect([scale() > 1, scale() < SCHEDULE.ring.zoom]).toStrictEqual([true, true])
  })

  test('zooms back out to the whole network once the place is closed', async () => {
    const { map } = await ringed(PORTLAND.station)
    await map.get('.tm-ring-close').trigger('click')
    await after(DURATIONS.fade)
    await glided()
    expect(map.get('.tm-ring-plate > g[transform]').attributes('transform')).toBe('translate(0 0) scale(1)')
  })

  test('lands at once and closes at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const map = mount(RingMap)
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    expect(seen(map)[2]).toBe(SCHEDULE.ring.zoom)
    await map.get('.tm-ring-close').trigger('click')
    expect(map.find('.tm-ring-ring').exists()).toBe(false)
  })
})

describe('closing a place', () => {
  test('comes back once the cross on the chip closes the place picked, after its ring shrinks away', async () => {
    const { map, plate } = await ringed(PORTLAND.station)
    expect(map.get('.tm-ring-close').attributes('aria-label')).toBe(`Close ${PORTLAND.title}, back to every gauge`)
    await map.get('.tm-ring-close').trigger('click')
    expect([plate.classes(), map.find('.tm-ring-ring').exists()]).toStrictEqual([
      expect.arrayContaining(['tm-ring-leaving']), true
    ])
    await after(DURATIONS.fade)
    expect([map.find('.tm-ring-ring').exists(), map.find('.tm-ring-close').exists()]).toStrictEqual([false, false])
    expect(map.classes()).toContain('tm-ring-whole')
  })

  test('sets its key aside while a place is picked, and back once the place is closed', async () => {
    const { map } = await ringed(PORTLAND.station)
    expect(map.get('.tm-ring-keyed').attributes()).toHaveProperty('inert')
    await map.get('.tm-ring-close').trigger('click')
    await after(DURATIONS.fade)
    expect(map.get('.tm-ring-keyed').attributes()).not.toHaveProperty('inert')
  })
})
