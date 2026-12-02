// @vitest-environment happy-dom
import { Menu }             from '@tidemark/kit/controls'
import { DURATIONS }        from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { PLATE }                from '../../../../../../docs/.vitepress/lib/shared/schedule/ring.ts'
import { SCHEDULE }             from '../../../../../../docs/.vitepress/lib/shared/schedule/schemas.ts'
import * as schedule            from '../../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { RingMap }              from '../../../../../../docs/.vitepress/theme/components/schedule/ring/map.tsx'
import { after, asking, test }  from '../../../../common/harness/mounting.ts'
import { glided, ringed, seen } from '../../../../common/schedule/ring.ts'

const PORTLAND = schedule.placeOf('NWLON_8418150')

describe('the hue the map hands its parts', () => {
  test('hands the passes’ hue over the whole network and the picked place’s kind once one is picked', async () => {
    const whole  = mount(RingMap)
    const { map } = await ringed(PORTLAND.station)
    expect([whole.attributes('style'), map.attributes('style')]).toStrictEqual([
      expect.stringContaining('--tm-hue: var(--tm-apricot-shown)'),
      expect.stringContaining('--tm-hue: var(--tm-celadon-shown)')
    ])
  })
})

describe('drawing in to a place', () => {
  test('zooms in on the place picked, each mark keeping its own size where the place now stands', async () => {
    const { map } = await ringed(PORTLAND.station)
    const [x, y, k] = seen(map)
    const [px, py] = PLATE.place(PORTLAND)
    const picked   = map.get('[data-picked]')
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
    await map.get('[data-close]').trigger('click')
    await after(DURATIONS.fade)
    await glided()
    expect(map.get('[data-plate] > g[transform]').attributes('transform')).toBe('translate(0 0) scale(1)')
  })

  test('lands at once and closes at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const map = mount(RingMap)
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    expect(seen(map)[2]).toBe(SCHEDULE.ring.zoom)
    await map.get('[data-close]').trigger('click')
    expect(map.find('[data-ring]').exists()).toBe(false)
  })
})

describe('closing a place', () => {
  test('comes back once the cross on the chip closes the place picked, after its ring shrinks away', async () => {
    const { map, plate } = await ringed(PORTLAND.station)
    expect(map.get('[data-close]').attributes('aria-label')).toBe(`Close ${PORTLAND.title}, back to every gauge`)
    await map.get('[data-close]').trigger('click')
    expect([plate.attributes('data-leaving'), map.find('[data-ring]').exists()]).toStrictEqual([
      '', true
    ])
    await after(DURATIONS.fade)
    expect([map.find('[data-ring]').exists(), map.find('[data-close]').exists()]).toStrictEqual([false, false])
    expect(map.attributes('data-whole')).toBe('')
  })

  test('sets its key aside while a place is picked, and back once the place is closed', async () => {
    const { map } = await ringed(PORTLAND.station)
    expect(map.get('[data-keyed]').attributes()).toHaveProperty('inert')
    await map.get('[data-close]').trigger('click')
    await after(DURATIONS.fade)
    expect(map.get('[data-keyed]').attributes()).not.toHaveProperty('inert')
  })
})
