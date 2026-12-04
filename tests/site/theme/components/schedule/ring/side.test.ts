// @vitest-environment happy-dom
import { Menu }             from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { NETWORK, NETWORK_SAID } from '../../../../../../docs/.vitepress/lib/shared/schedule/network.ts'
import * as schedule             from '../../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { RingMap }               from '../../../../../../docs/.vitepress/theme/components/schedule/ring/map.tsx'
import { test }                  from '../../../../common/harness/mounting.ts'
import { ringed }                from '../../../../common/schedule/ring.ts'

const PORTLAND = schedule.placeOf('NWLON_8418150')

describe('every gauge beside the whole network', () => {
  test('gathers every place under the count of pass numbers over it, the most first', () => {
    const map      = mount(RingMap)
    const gathered = schedule.gathered()
    expect(map.findAll('[data-gathering]').map(row => [row.attributes('aria-label'), row.get('span').text()]))
      .toStrictEqual(gathered.map(group => [group.label, String(group.places[0]!.numbers.length)]))
    expect(map.findAll('[data-gauge]').map(dot => dot.attributes('aria-label')))
      .toStrictEqual(gathered.flatMap(group => group.places.map(place => `${place.name}, ${schedule.passesPerCycle(place)}`)))
  })

  test('hatches the retired gauge and leaves clear the gauges no pass covers', () => {
    const map = mount(RingMap)
    expect(map.findAll('[data-gauge][data-retired]').map(dot => dot.attributes('aria-label')!.split(',')[0]))
      .toStrictEqual(schedule.PLACES.filter(place => place.kind === 'retired').map(place => place.name))
    expect(map.findAll('[data-none] [data-gauge]'))
      .toHaveLength(schedule.PLACES.filter(place => place.numbers.length === 0).length)
  })

  test.each([
    ['pointerenter', 'pointerleave'],
    ['focus', 'blur']
  ])('names a gauge on the map on %s of its dot, and lets it go on %s', async (on, off) => {
    const map = mount(RingMap)
    const dot = map.findAll('[data-gauge]').find(one => one.attributes('aria-label')!.startsWith(PORTLAND.name))!
    await dot.trigger(on)
    expect(map.findAll('[data-tag][data-reached="hover"] span').map(text => text.text()))
      .toStrictEqual([PORTLAND.title, schedule.passesPerCycle(PORTLAND)])
    await dot.trigger(off)
    expect(map.find('[data-reached="hover"]').exists()).toBe(false)
  })

  test('grows the dot of a gauge the pointer reaches on the map', async () => {
    const { map, point } = await ringed(NETWORK)
    point('pointermove', PORTLAND)
    await nextTick()
    expect(map.get('[data-gauge][data-near]').attributes('aria-label')).toMatch(new RegExp(`^${PORTLAND.name},`, 'u'))
  })

  test('picks a gauge whose dot is pressed, trading the gathering for its passes', async () => {
    const map = mount(RingMap)
    await map.findAll('[data-gauge]').find(one => one.attributes('aria-label')!.startsWith(PORTLAND.name))!.trigger('click')
    expect([map.get('.tm-menu-title').text(), map.find('[data-gathered]').exists()]).toStrictEqual([PORTLAND.title, false])
    expect(map.findAll('button[data-pass]')).toHaveLength(PORTLAND.sides.length)
  })
})

describe('the whole network', () => {
  test('opens the map, with the key to the marks it draws in the map’s corner', () => {
    const map = mount(RingMap)
    expect(map.get('.tm-menu-chip .tm-menu-prompt').text()).toBe('Choose a gauge…')
    expect(map.findAll('[data-keyed] .tm-mark-key-name').map(name => name.element.firstChild!.textContent))
      .toStrictEqual(['Anchor', 'Target', 'Retired', 'Half swath'])
    expect(map.find('[data-close]').exists()).toBe(false)
    expect(map.find('[data-column] .tm-mark-key').exists()).toBe(false)
    expect(map.findAll('[data-plate] .tr-gauge')).toHaveLength(schedule.PLACES.length)
    expect(map.findAll('button[data-pass]')).toHaveLength(0)
    expect(map.find('[aria-live]').text()).toBe(NETWORK_SAID)
    expect(map.attributes('data-whole')).toBe('')
    expect(map.get('[data-plate]').attributes('aria-label')).toBe(NETWORK_SAID)
  })

  test('lists only the places in its menu, the cross standing for the whole network', () => {
    const menu = mount(RingMap).findComponent(Menu)
    const keys = menu.props('groups').flatMap(group => group.options.map(option => option.key))
    expect([keys.length, keys.includes(NETWORK)]).toStrictEqual([schedule.PLACES.length, false])
    expect(menu.props('unpicked')?.key).toBe(NETWORK)
  })
})
