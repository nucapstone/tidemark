// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick }      from 'vue'

import { ringPlate }             from '../../../../../lib/shared/schedule/ring.ts'
import { SCHEDULE }              from '../../../../../lib/shared/schedule/schemas.ts'
import * as schedule             from '../../../../../lib/shared/schedule/schedule.ts'
import { Menu }                  from '../../../../../theme/controls/menu.ts'
import { RingMap }               from '../../../../../theme/components/schedule/ring/map.ts'
import { test }                  from '../../../../common/mounting.ts'

const PLATE    = ringPlate()
const START    = schedule.placeOf(SCHEDULE.ring.start)
const GAPPED   = schedule.PLACES.find(place => place.sides.some(side => !schedule.covering(side)))!
const PORTLAND = schedule.placeOf('NWLON_8418150')

/**
 * The ring map on the page over a table standing for its region, with the
 * plate laid out one pixel to a unit from the window's corner, since happy-dom
 * lays out nothing.
 */
function ringed() {
  const map   = mount(RingMap, {
    attachTo : document.body,
    slots    : { default: () => [h('table', 'every side')] }
  })
  const plate = map.find<SVGSVGElement>('.tm-ring-plate')
  const laid  = DOMRect.fromRect({ height: PLATE.height, width: PLATE.width, x: 0, y: 0 })
  plate.element.getBoundingClientRect = () => laid
  const at = (place: schedule.Place) => {
    const [clientX, clientY] = PLATE.place(place)
    return { clientX, clientY }
  }
  return {
    map,
    plate,
    point : (kind: string, place: schedule.Place, pointerType = 'mouse') =>
      plate.element.dispatchEvent(new PointerEvent(kind, { bubbles: true, ...at(place), pointerType })),
    rows  : () => map.findAll('.tm-ring-row')
  }
}

describe('the ring’s label', () => {
  test.for([
    { anchor: 'middle', below: true, station: SCHEDULE.ring.start },
    { anchor: 'start', below: false, station: 'NWLON_8419870' },
    { anchor: 'end', below: true, station: 'NWLON_8410140' }
  ])('stands inside the plate around $station, held to a margin near a side', async ({
    anchor, below, station
  }) => {
    const { map } = ringed()
    await map.findComponent(Menu).vm.$emit('update:picked', station)
    const label = map.get('.tm-ring-span')
    expect([label.attributes('text-anchor'), Number(label.attributes('y')) > 0])
      .toStrictEqual([anchor, below])
  })
})

describe('the list beside the map', () => {
  test('opens on the place the tuning names, with a row for every pass near it', () => {
    const { map, rows } = ringed()
    expect(map.find('.tm-menu-title').text()).toBe(START.title)
    expect(rows()).toHaveLength(START.sides.length)
    expect(map.find('.visually-hidden').text()).toBe(schedule.sitting(START))
  })

  test('names each row’s pass, the way it flew, and where its track runs, and marks the gap', async () => {
    const { map, rows } = ringed()
    await map.findComponent(Menu).vm.$emit('update:picked', GAPPED.station)
    const gap = rows().find(row => row.classes().includes('tm-ring-gap'))!
    expect(gap.attributes('aria-label')).toMatch(/^Pass \d+, (north|south)bound, its track \d+\.\d km from the gauge, which sits to its (left|right), in the gap$/u)
    expect(map.findAll('.tm-ring-heading').map(heading => heading.text())).toContain('In the gap of')
  })

  test('sets a place with no pass in its gap under one heading alone', () => {
    const { map } = ringed()
    expect(map.findAll('.tm-ring-heading').map(heading => heading.text())).toStrictEqual(['Covered by'])
  })

  test('folds the region’s table shut beneath the widget', () => {
    expect(ringed().map.find('details.tm-values table').text()).toBe('every side')
  })
})

describe('pointing at a pass', () => {
  test.each([
    ['pointerenter', 'pointerleave'],
    ['focus', 'blur']
  ])('lights its row and its track on %s, and lets them go on %s', async (on, off) => {
    const { map, plate, rows } = ringed()
    const [row] = rows()
    const pass  = row!.attributes('data-pass')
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
    const { map, plate, rows } = ringed()
    await rows()[0]!.trigger('click')
    expect(plate.classes()).toContain('tm-ring-focus')
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    expect(plate.classes()).not.toContain('tm-ring-focus')
  })

  test('draws the line to a track in the gap in the gap’s own marks', async () => {
    const { map, rows } = ringed()
    await map.findComponent(Menu).vm.$emit('update:picked', GAPPED.station)
    await rows().find(row => row.classes().includes('tm-ring-gap'))!.trigger('pointerenter')
    expect(map.find('.tm-ring-reach').classes()).toContain('tm-ring-gap')
  })
})

describe('picking a place', () => {
  test('carries the ring and the pin to a place the menu picks, and lights its passes', async () => {
    const { map } = ringed()
    const before  = map.find<SVGGElement>('.tm-ring-ring').element.style.transform
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    expect(map.find<SVGGElement>('.tm-ring-ring').element.style.transform).not.toBe(before)
    expect(map.findAll('.tm-ring-lit')).toHaveLength(PORTLAND.sides.length)
    expect(map.find('.tm-ring-picked').attributes('data-station')).toBe(PORTLAND.station)
  })

  test('picks the place whose dot a press lands on, and nothing where it lands on open water', async () => {
    const { map, plate, point } = ringed()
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
    const { map, plate, point } = ringed()
    point('pointermove', PORTLAND)
    await nextTick()
    expect(map.find('.tm-ring-hover text').text()).toBe(PORTLAND.name)
    expect(map.find('.tm-ring-near').attributes('data-station')).toBe(PORTLAND.station)
    await plate.trigger('pointerleave')
    expect(map.find('.tm-ring-hover').exists()).toBe(false)
  })

  test('names nothing under a finger, which picks by pressing rather than by resting', async () => {
    const { map, point } = ringed()
    point('pointermove', PORTLAND, 'touch')
    await nextTick()
    expect(map.find('.tm-ring-hover').exists()).toBe(false)
  })

  test('rings a place the menu previews, but not the place already picked', async () => {
    const { map } = ringed()
    await map.findComponent(Menu).vm.$emit('preview', PORTLAND.station)
    expect(map.find('.tm-ring-ghost text').text()).toBe(PORTLAND.name)
    await map.findComponent(Menu).vm.$emit('preview', START.station)
    expect(map.find('.tm-ring-ghost').exists()).toBe(false)
  })

  test('sets a name on the dot’s left where the plate leaves too little room on its right', async () => {
    const { map } = ringed()
    const east    = schedule.PLACES.at(-1)!
    await map.findComponent(Menu).vm.$emit('preview', east.station)
    expect(map.find('.tm-ring-ghost text').attributes('text-anchor')).toBe('end')
  })
})
