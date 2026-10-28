// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { NETWORK, NETWORK_SAID } from '../../../../../lib/shared/schedule/network.ts'
import * as schedule             from '../../../../../lib/shared/schedule/schedule.ts'
import { RingMap }               from '../../../../../theme/components/schedule/ring/map.ts'
import { Menu }                  from '../../../../../theme/controls/menu.ts'
import { test }                  from '../../../../common/harness/mounting.ts'
import { ringed }                from '../../../../common/schedule/ring.ts'

const PORTLAND = schedule.placeOf('NWLON_8418150')

describe('every gauge beside the whole network', () => {
  test('gathers every place under the count of pass numbers over it, the most first', () => {
    const map      = mount(RingMap)
    const gathered = schedule.gathered()
    expect(map.findAll('.tm-ring-gathering').map(row => [row.attributes('aria-label'), row.get('.tm-ring-count').text()]))
      .toStrictEqual(gathered.map(group => [group.label, String(group.places[0]!.numbers.length)]))
    expect(map.findAll('.tm-ring-gauge').map(dot => dot.attributes('aria-label')))
      .toStrictEqual(gathered.flatMap(group => group.places.map(place => `${place.name}, ${schedule.passesPerCycle(place)}`)))
  })

  test('hatches the retired gauge and leaves clear the gauges no pass covers', () => {
    const map = mount(RingMap)
    expect(map.findAll('.tm-ring-retired').map(dot => dot.attributes('aria-label')!.split(',')[0]))
      .toStrictEqual(schedule.PLACES.filter(place => place.kind === 'retired').map(place => place.name))
    expect(map.findAll('.tm-ring-none .tm-ring-gauge'))
      .toHaveLength(schedule.PLACES.filter(place => place.numbers.length === 0).length)
  })

  test.each([
    ['pointerenter', 'pointerleave'],
    ['focus', 'blur']
  ])('names a gauge on the map on %s of its dot, and lets it go on %s', async (on, off) => {
    const map = mount(RingMap)
    const dot = map.findAll('.tm-ring-gauge').find(one => one.attributes('aria-label')!.startsWith(PORTLAND.name))!
    await dot.trigger(on)
    expect(map.findAll('.tm-ring-tag.tm-ring-hover span').map(text => text.text()))
      .toStrictEqual([PORTLAND.title, schedule.passesPerCycle(PORTLAND)])
    await dot.trigger(off)
    expect(map.find('.tm-ring-hover').exists()).toBe(false)
  })

  test('grows the dot of a gauge the pointer reaches on the map', async () => {
    const { map, point } = await ringed(NETWORK)
    point('pointermove', PORTLAND)
    await nextTick()
    expect(map.get('.tm-ring-gauge.tm-ring-near').attributes('aria-label')).toMatch(new RegExp(`^${PORTLAND.name},`, 'u'))
  })

  test('picks a gauge whose dot is pressed, trading the gathering for its passes', async () => {
    const map = mount(RingMap)
    await map.findAll('.tm-ring-gauge').find(one => one.attributes('aria-label')!.startsWith(PORTLAND.name))!.trigger('click')
    expect([map.get('.tm-menu-title').text(), map.find('.tm-ring-gathered').exists()]).toStrictEqual([PORTLAND.title, false])
    expect(map.findAll('.tm-ring-row')).toHaveLength(PORTLAND.sides.length)
  })
})

describe('the whole network', () => {
  test('opens the map, with the key to the marks it draws in the map’s corner', () => {
    const map = mount(RingMap)
    expect(map.get('.tm-menu-chip .tm-menu-prompt').text()).toBe('Choose a gauge…')
    expect(map.findAll('.tm-ring-map .tm-mark-key-name').map(name => name.element.firstChild!.textContent))
      .toStrictEqual(['Anchor', 'Target', 'Retired', 'Half swath'])
    expect(map.find('.tm-ring-close').exists()).toBe(false)
    expect(map.find('.tm-ring-side .tm-mark-key').exists()).toBe(false)
    expect(map.findAll('.tm-ring-plate .tm-pin')).toHaveLength(schedule.PLACES.length)
    expect(map.findAll('.tm-ring-row')).toHaveLength(0)
    expect(map.find('[aria-live]').text()).toBe(NETWORK_SAID)
    expect(map.classes()).toContain('tm-ring-whole')
    expect(map.get('.tm-ring-plate').attributes('aria-label')).toBe(NETWORK_SAID)
  })

  test('lists only the places in its menu, the cross standing for the whole network', () => {
    const menu = mount(RingMap).findComponent(Menu)
    const keys = menu.props('groups').flatMap(group => group.options.map(option => option.key))
    expect([keys.length, keys.includes(NETWORK)]).toStrictEqual([schedule.PLACES.length, false])
    expect(menu.props('unpicked')?.key).toBe(NETWORK)
  })
})
