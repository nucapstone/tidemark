// @vitest-environment happy-dom
import { Menu }             from '@tidemark/kit/controls'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { NETWORK }       from '../../../../../../docs/.vitepress/lib/shared/schedule/network.ts'
import { PLATE }         from '../../../../../../docs/.vitepress/lib/shared/schedule/ring.ts'
import * as schedule     from '../../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { clicked, test } from '../../../../common/harness/mounting.ts'
import { START, ringed } from '../../../../common/schedule/ring.ts'

const GAPPED   = schedule.PLACES.find(place => place.sides.some(side => !schedule.covering(side)))!
const PORTLAND = schedule.placeOf('NWLON_8418150')
const EASTPORT = schedule.placeOf('NWLON_8410140')

describe('reaching a place on the whole network', () => {
  test('names a place under the pointer over its passes per cycle', async () => {
    const { map, point } = await ringed(NETWORK)
    point('pointermove', START)
    await nextTick()
    expect(map.findAll('[data-tag][data-reached="hover"] span').map(text => text.text()))
      .toStrictEqual([START.title, `${START.perCycle.toFixed(2)} passes a cycle`])
  })

  test('names a place the menu previews, and nothing once the menu lets it go', async () => {
    const { map } = await ringed(NETWORK)
    await map.findComponent(Menu).vm.$emit('preview', PORTLAND.station)
    expect(map.find('[data-tag][data-reached="ghost"] span').text()).toBe(PORTLAND.title)
    await map.findComponent(Menu).vm.$emit('preview')
    expect(map.find('[data-reached="ghost"]').exists()).toBe(false)
  })

  test('opens the ring around a place pressed on it', async () => {
    const { map, point } = await ringed(NETWORK)
    point('click', PORTLAND)
    await nextTick()
    expect(map.find('.tm-menu-title').text()).toBe(PORTLAND.title)
    expect(map.findAll('button[data-pass]')).toHaveLength(PORTLAND.sides.length)
  })

  test.each([
    { by: 'a mouse',                                      kind: 'mouse',   picked: 'Choose a gauge…' },
    { by: 'a finger',                                     kind: 'touch',   picked: EASTPORT.title },
    { by: 'a tap in Safari before 18.2, no pointer type', kind: undefined, picked: EASTPORT.title }
  ])('picks a place near a press by $by only within that pointer’s reach', async ({ kind, picked }) => {
    const { lay, map } = await ringed(NETWORK)
    const [x, y]       = PLATE.place(EASTPORT)
    lay().element.dispatchEvent(clicked({ bubbles: true, clientX: x - 17, clientY: y }, kind))
    await nextTick()
    expect(map.get('.tm-menu-chip .tm-menu-title').text()).toBe(picked)
  })
})

describe('the ring’s label', () => {
  test.for(schedule.PLACES.map(place => [place.title, place.station] as const))(
    'stands centered above the ring around %s, inside the plate', async ([, station]) => {
      const { map } = await ringed(station)
      const label   = map.get('[data-span]')
      const picked  = map.get('[data-picked]')
      const [x, y]  = [Number(label.attributes('x')), Number(label.attributes('y'))]
      expect([label.attributes('text-anchor'), x, y < Number(picked.attributes('cy')), y > 0])
        .toStrictEqual(['middle', Number(picked.attributes('cx')), true, true])
    })
})

describe('the list beside the map', () => {
  test('holds a row for every pass near the place picked', async () => {
    const { map, rows } = await ringed()
    expect(map.find('.tm-menu-title').text()).toBe(START.title)
    expect(rows()).toHaveLength(START.sides.length)
    expect(map.find('[aria-live]').text()).toBe(schedule.sitting(START))
  })

  test('names each row’s pass, the way it flew, and where its track runs, and marks the gap', async () => {
    const { map, rows } = await ringed(GAPPED.station)
    const gap           = rows().find(row => row.attributes('data-gap') !== undefined)!
    expect(gap.attributes('aria-label')).toMatch(/^Pass \d+, (north|south)bound, its track \d+\.\d km from the gauge, which sits to its (left|right), in the gap$/u)
    expect(map.findAll('[data-heading]').map(heading => heading.text())).toContain('In the gap of')
  })

  test('sets a place with no pass in its gap under one heading alone', async () => {
    const { map } = await ringed()
    expect(map.findAll('[data-heading]').map(heading => heading.text())).toStrictEqual(['Covered by'])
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
    expect(row!.attributes('data-hot')).toBe('')
    expect(plate.attributes('data-focus')).toBe('')
    expect(map.find(`g[data-pass="${pass}"]`).attributes('data-hot')).toBe('')
    expect(map.get('[data-distance]').text()).toMatch(/^\d+\.\d km$/u)
    await row!.trigger(off)
    expect(plate.attributes('data-focus')).toBeUndefined()
    expect([map.find('[data-reach]').exists(), map.find('[data-distance]').exists()]).toStrictEqual([false, false])
  })

  test.for(schedule.PLACES.flatMap(place => place.sides.map(side => [place.title, side.pass_number, place] as const)))(
    'names the distance from %s to pass %i beside the track’s nearest point, away from the place', async ([, pass, place]) => {
      const { map, rows } = await ringed(place.station)
      await rows().find(row => row.attributes('data-pass') === String(pass))!.trigger('pointerenter')
      const [ax, , fx, fy] = map.get('[data-reach] path').attributes('d')!.match(/-?[\d.]+/gu)!.map(Number)
      const card           = map.get<HTMLElement>('[data-distance]')
      const style          = card.element.style
      const shares         = [`${style.left}${style.right}`, style.top].map(placed =>
        Number([...placed.matchAll(/([\d.]+)%/gu)].at(-1)![1]))
      expect(shares).toStrictEqual([fx! / PLATE.width * 100, fy! / PLATE.height * 100].map(share => expect.closeTo(share, 1)))
      expect(card.attributes('style')).toContain(['right:', 'left:'][Number(fx! >= ax!)])
    })

  test('holds a pass pressed, and lets it go once another place is picked', async () => {
    const { map, plate, rows } = await ringed()
    await rows()[0]!.trigger('click')
    expect(plate.attributes('data-focus')).toBe('')
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    expect(plate.attributes('data-focus')).toBeUndefined()
  })

  test('draws the line to a track in the gap in the gap’s own marks', async () => {
    const { map, rows } = await ringed(GAPPED.station)
    await rows().find(row => row.attributes('data-gap') !== undefined)!.trigger('pointerenter')
    expect([map.get('[data-reach]').attributes('data-reach'), map.get('[data-distance]').attributes('data-gap')])
      .toStrictEqual(['gap', ''])
  })
})

describe('picking a place', () => {
  test('carries the ring and the pin to a place the menu picks, and lights its passes', async () => {
    const { map } = await ringed()
    const before  = map.get('[data-ring]').attributes('transform')
    await map.findComponent(Menu).vm.$emit('update:picked', PORTLAND.station)
    expect(map.get('[data-ring]').attributes('transform')).not.toBe(before)
    expect(map.findAll('g[data-covers]')).toHaveLength(PORTLAND.sides.length)
    expect(map.find('[data-picked]').attributes('data-station')).toBe(PORTLAND.station)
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
    expect(map.find('[data-tag][data-reached="hover"] span').text()).toBe(PORTLAND.title)
    expect(map.find('circle[data-near]').attributes('data-station')).toBe(PORTLAND.station)
    await plate.trigger('pointerleave')
    expect(map.find('[data-reached="hover"]').exists()).toBe(false)
  })

  test('names nothing under a finger, which picks by pressing rather than by resting', async () => {
    const { map, point } = await ringed()
    point('pointermove', PORTLAND, 'touch')
    await nextTick()
    expect(map.find('[data-reached="hover"]').exists()).toBe(false)
  })

  test('rings a place the menu previews, but not the place already picked', async () => {
    const { map } = await ringed()
    await map.findComponent(Menu).vm.$emit('preview', PORTLAND.station)
    expect(map.find('[data-tag][data-reached="ghost"] span').text()).toBe(PORTLAND.title)
    await map.findComponent(Menu).vm.$emit('preview', START.station)
    expect(map.find('[data-reached="ghost"]').exists()).toBe(false)
  })

  test('sets a name on the dot’s left where the plate leaves too little room on its right', async () => {
    const { map } = await ringed()
    const east    = schedule.PLACES.at(-1)!
    await map.findComponent(Menu).vm.$emit('preview', east.station)
    expect(map.get('[data-tag][data-reached="ghost"]').attributes('data-side')).toBe('left')
  })
})
