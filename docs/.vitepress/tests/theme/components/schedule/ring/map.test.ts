// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick }      from 'vue'

import { NETWORK, NETWORK_SAID } from '../../../../../lib/shared/schedule/network.ts'
import { PLATE }                 from '../../../../../lib/shared/schedule/ring.ts'
import * as schedule             from '../../../../../lib/shared/schedule/schedule.ts'
import { Menu }                  from '../../../../../theme/controls/menu.ts'
import { RingMap }               from '../../../../../theme/components/schedule/ring/map.ts'
import { test }                  from '../../../../common/mounting.ts'

const START    = schedule.placeOf('Hohonu_tide_Port_Clyde_ME')
const GAPPED   = schedule.PLACES.find(place => place.sides.some(side => !schedule.covering(side)))!
const PORTLAND = schedule.placeOf('NWLON_8418150')
const EASTPORT = schedule.placeOf('NWLON_8410140')

/**
 * Where a place stands in the window, with the plate laid out one pixel to a
 * unit from the window's corner.
 */
function at(place: schedule.Place) {
  const [clientX, clientY] = PLATE.place(place)
  return { clientX, clientY }
}

/**
 * The ring map on the page over a table standing for its region, opened on
 * `station` through its menu, with the plate laid out one pixel to a unit from
 * the window's corner, since happy-dom lays out nothing. `lay` lays out the
 * plate again once the map trades one view for the other.
 */
async function ringed(station = START.station) {
  const map = mount(RingMap, {
    attachTo : document.body,
    slots    : { default: () => [h('table', 'every side')] }
  })
  await map.findComponent(Menu).vm.$emit('update:picked', station)
  const laid = DOMRect.fromRect({ height: PLATE.height, width: PLATE.width, x: 0, y: 0 })
  const lay  = () => {
    const plate = map.find<SVGSVGElement>('.tm-ring-plate')
    plate.element.getBoundingClientRect = () => laid
    return plate
  }
  return {
    lay,
    map,
    plate : lay(),
    point : (kind: string, place: schedule.Place, pointerType = 'mouse') =>
      lay().element.dispatchEvent(new PointerEvent(kind, { bubbles: true, ...at(place), pointerType })),
    rows  : () => map.findAll('.tm-ring-row')
  }
}

describe('the whole network', () => {
  test('opens the map, with the key to the marks it draws in the map’s corner', () => {
    const map = mount(RingMap)
    expect(map.find('.tm-menu-title').text()).toBe('Every gauge')
    expect(map.findAll('.tm-ring-map .tm-mark-key-row').map(row => row.text()))
      .toStrictEqual(['Anchor', 'Target', 'Retired', 'Half swath'])
    expect(map.find('.tm-ring-side .tm-mark-key').exists()).toBe(false)
    expect(map.findAll('.tm-ring-plate .tm-pin')).toHaveLength(schedule.PLACES.length)
    expect(map.findAll('.tm-ring-row')).toHaveLength(0)
    expect(map.find('.visually-hidden').text()).toBe(NETWORK_SAID)
    expect(map.classes()).toContain('tm-ring-whole')
    expect(map.get('.tm-ring-plate').attributes('aria-label')).toBe(NETWORK_SAID)
  })

  test('leads the menu ahead of every place', () => {
    const menu = mount(RingMap).findComponent(Menu)
    expect(menu.props('groups')[0]!.options.map(option => option.key)).toStrictEqual([NETWORK])
  })

  test('comes back once the menu picks it after a place', async () => {
    const { map } = await ringed()
    await map.findComponent(Menu).vm.$emit('update:picked', NETWORK)
    expect(map.find('.tm-ring-ring').exists()).toBe(false)
    expect(map.findAll('.tm-mark-key-row')).toHaveLength(4)
  })
})

describe('reaching a place on the whole network', () => {
  test('names a place under the pointer over its passes per cycle', async () => {
    const { map, point } = await ringed(NETWORK)
    point('pointermove', START)
    await nextTick()
    expect(map.findAll('.tm-ring-hover text').map(text => text.text()))
      .toStrictEqual([START.title, `${START.perCycle.toFixed(2)} passes a cycle`])
  })

  test('names a place the menu previews, though never the network itself', async () => {
    const { map } = await ringed(NETWORK)
    await map.findComponent(Menu).vm.$emit('preview', PORTLAND.station)
    expect(map.find('.tm-ring-ghost text').text()).toBe(PORTLAND.title)
    await map.findComponent(Menu).vm.$emit('preview', NETWORK)
    expect(map.find('.tm-ring-ghost').exists()).toBe(false)
  })

  test('opens the ring around a place pressed on it', async () => {
    const { map, point } = await ringed(NETWORK)
    point('click', PORTLAND)
    await nextTick()
    expect(map.find('.tm-menu-title').text()).toBe(PORTLAND.title)
    expect(map.findAll('.tm-ring-row')).toHaveLength(PORTLAND.sides.length)
  })

  test('picks a place a finger presses near, where a mouse pressing at that spot picks nothing', async () => {
    const press = async (pointerType: string) => {
      const { lay, map } = await ringed(NETWORK)
      const [x, y]       = PLATE.place(EASTPORT)
      const reached      = { bubbles: true, clientX: x - 17, clientY: y, pointerType }
      lay().element.dispatchEvent(new PointerEvent('click', reached))
      await nextTick()
      return map.find('.tm-menu-title').text()
    }
    expect([await press('mouse'), await press('touch')]).toStrictEqual(['Every gauge', EASTPORT.title])
  })
})

describe('the ring’s label', () => {
  test.for([
    { anchor: 'middle', below: true, station: START.station },
    { anchor: 'start', below: false, station: 'NWLON_8419870' },
    { anchor: 'end', below: true, station: 'NWLON_8410140' }
  ])('stands inside the plate around $station, held to a margin near a side', async ({
    anchor, below, station
  }) => {
    const { map } = await ringed(station)
    const label   = map.get('.tm-ring-span')
    expect([label.attributes('text-anchor'), Number(label.attributes('y')) > 0])
      .toStrictEqual([anchor, below])
  })
})

describe('the list beside the map', () => {
  test('holds a row for every pass near the place picked', async () => {
    const { map, rows } = await ringed()
    expect(map.find('.tm-menu-title').text()).toBe(START.title)
    expect(rows()).toHaveLength(START.sides.length)
    expect(map.find('.visually-hidden').text()).toBe(schedule.sitting(START))
  })

  test('names each row’s pass, the way it flew, and where its track runs, and marks the gap', async () => {
    const { map, rows } = await ringed(GAPPED.station)
    const gap           = rows().find(row => row.classes().includes('tm-ring-gap'))!
    expect(gap.attributes('aria-label')).toMatch(/^Pass \d+, (north|south)bound, its track \d+\.\d km from the gauge, which sits to its (left|right), in the gap$/u)
    expect(map.findAll('.tm-ring-heading').map(heading => heading.text())).toContain('In the gap of')
  })

  test('sets a place with no pass in its gap under one heading alone', async () => {
    const { map } = await ringed()
    expect(map.findAll('.tm-ring-heading').map(heading => heading.text())).toStrictEqual(['Covered by'])
  })

  test('folds the region’s table shut beneath the widget', async () => {
    expect((await ringed()).map.find('details.tm-values table').text()).toBe('every side')
  })
})

describe('pointing at a pass', () => {
  test.each([
    ['pointerenter', 'pointerleave'],
    ['focus', 'blur']
  ])('lights its row and its track on %s, and lets them go on %s', async (on, off) => {
    const { map, plate, rows } = await ringed()
    const [row]                = rows()
    const pass                 = row!.attributes('data-pass')
    await row!.trigger(on)
    expect(row!.classes()).toContain('tm-ring-hot')
    expect(plate.classes()).toContain('tm-ring-focus')
    expect(map.find(`.tm-ring-lit[data-pass="${pass}"]`).classes()).toContain('tm-ring-hot')
    expect(map.find('.tm-ring-reach text').text()).toMatch(/^\d+\.\d km$/u)
    await row!.trigger(off)
    expect(plate.classes()).not.toContain('tm-ring-focus')
    expect(map.find('.tm-ring-reach').exists()).toBe(false)
  })

  test('holds a pass pressed, and lets it go once another place is picked', async () => {
    const { map, plate, rows } = await ringed()
    await rows()[0]!.trigger('click')
    expect(plate.classes()).toContain('tm-ring-focus')
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    expect(plate.classes()).not.toContain('tm-ring-focus')
  })

  test('draws the line to a track in the gap in the gap’s own marks', async () => {
    const { map, rows } = await ringed(GAPPED.station)
    await rows().find(row => row.classes().includes('tm-ring-gap'))!.trigger('pointerenter')
    expect(map.find('.tm-ring-reach').classes()).toContain('tm-ring-gap')
  })
})

describe('picking a place', () => {
  test('carries the ring and the pin to a place the menu picks, and lights its passes', async () => {
    const { map } = await ringed()
    const before  = map.find<SVGGElement>('.tm-ring-ring').element.style.transform
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    expect(map.find<SVGGElement>('.tm-ring-ring').element.style.transform).not.toBe(before)
    expect(map.findAll('.tm-ring-lit')).toHaveLength(PORTLAND.sides.length)
    expect(map.find('.tm-ring-picked').attributes('data-station')).toBe(PORTLAND.station)
  })

  test('picks the place whose dot a press lands on, and nothing where it lands on open water', async () => {
    const { map, plate, point } = await ringed()
    point('click', PORTLAND)
    await nextTick()
    expect(map.find('.tm-menu-title').text()).toBe(PORTLAND.title)
    plate.element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 2, clientY: 2 }))
    await nextTick()
    expect(map.find('.tm-menu-title').text()).toBe(PORTLAND.title)
  })
})

describe('naming a place on the map', () => {
  test('names a place under the pointer beside its dot, and no longer once the pointer leaves', async () => {
    const { map, plate, point } = await ringed()
    point('pointermove', PORTLAND)
    await nextTick()
    expect(map.find('.tm-ring-hover text').text()).toBe(PORTLAND.title)
    expect(map.find('.tm-ring-near').attributes('data-station')).toBe(PORTLAND.station)
    await plate.trigger('pointerleave')
    expect(map.find('.tm-ring-hover').exists()).toBe(false)
  })

  test('names nothing under a finger, which picks by pressing rather than by resting', async () => {
    const { map, point } = await ringed()
    point('pointermove', PORTLAND, 'touch')
    await nextTick()
    expect(map.find('.tm-ring-hover').exists()).toBe(false)
  })

  test('rings a place the menu previews, but not the place already picked', async () => {
    const { map } = await ringed()
    await map.findComponent(Menu).vm.$emit('preview', PORTLAND.station)
    expect(map.find('.tm-ring-ghost text').text()).toBe(PORTLAND.title)
    await map.findComponent(Menu).vm.$emit('preview', START.station)
    expect(map.find('.tm-ring-ghost').exists()).toBe(false)
  })

  test('sets a name on the dot’s left where the plate leaves too little room on its right', async () => {
    const { map } = await ringed()
    const east    = schedule.PLACES.at(-1)!
    await map.findComponent(Menu).vm.$emit('preview', east.station)
    expect(map.find('.tm-ring-ghost text').attributes('text-anchor')).toBe('end')
  })
})
