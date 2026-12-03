// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as circuit             from '../../../../../docs/.vitepress/lib/shared/orbit/circuit.ts'
import * as orbit               from '../../../../../docs/.vitepress/lib/shared/orbit/orbit.ts'
import { FLIGHT }               from '../../../../../docs/.vitepress/lib/shared/orbit/schemas.ts'
import { SECTIONS }             from '../../../../../docs/.vitepress/lib/shared/site/registries.ts'
import { OrbitPlate }           from '../../../../../docs/.vitepress/theme/components/orbit/orbit.tsx'
import * as markup              from '../../../common/harness/markup.ts'
import { asking, frames, test } from '../../../common/harness/mounting.ts'

const COUNT = SECTIONS.length
const PLACE = ['class', 'cx', 'cy', 'r']

/**
 * The plate as the page mounts it, which tells the page every station it reads.
 */
const plate = () => {
  const drawn = mount(OrbitPlate, { attachTo: document.body })
  return {
    drawn   : drawn,
    face    : drawn.get<HTMLElement>('.w-orbit'),
    reached : (): unknown[] => (drawn.emitted('read') ?? []).map(([reached]) => reached),
    station : (index: number) => drawn.get(`[data-station="${index}"]`)
  }
}

/**
 * Presses `key` on `station`, as a reader's keyboard would.
 */
const pressed = (station: Element, key: string): KeyboardEvent => {
  const press = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })
  station.dispatchEvent(press)

  return press
}

/**
 * Each ring `drawn` writes, as the attributes that place it.
 */
const ringsIn = (drawn: string): (string | null)[][] =>
  markup.elementsIn(drawn).map(({ node }) => PLACE.map(named => markup.attributeOf(node, named) ?? null))

/**
 * Each ring a reading or a lap's miss has left on `face`, as the attributes
 * that place it.
 */
const ringsOn = (face: Element): (string | null)[][] => {
  const rings = face.querySelector(`.${orbit.hook('rings')}`)!
  return [...rings.children].map(ring => PLACE.map(named => ring.getAttribute(named)))
}

describe('the plate on the page', () => {
  test('draws a station for every section, named for a screen reader', () => {
    const { drawn } = plate()
    expect(drawn.findAll('[data-station]').map(station => station.attributes('aria-label')))
      .toStrictEqual(SECTIONS.map(({ label }, index) => `${index + 1}, ${label}`))
  })

  test('rests in the gap under reduced motion, reading nothing until a reader chooses', async () => {
    await asking('reduce')
    const { reached } = plate()
    expect(requestAnimationFrame).not.toHaveBeenCalled()
    expect(reached()).toStrictEqual([])
  })

  test('flies on the browser’s clock, reading every station and then this address', () => {
    const { reached } = plate()
    frames(FLIGHT.lap + 0.5)
    expect(reached()).toStrictEqual([...SECTIONS.keys(), 'here'])
  })

  test('clears the pins at a lap’s end and draws the miss in on the mark for this address', () => {
    const { face } = plate()
    frames(FLIGHT.lap + 0.5)
    expect(face.findAll('[data-read]')).toHaveLength(0)
    expect(ringsOn(face.element)).toContainEqual(ringsIn(orbit.miss())[0])
  })
})

describe('choosing a station on the plate', () => {
  test('reads the station a reader clicks, pins it, and rings it once from its halo', async () => {
    await asking('reduce')
    const { face, reached, station } = plate()
    await station(3).trigger('click')
    expect(reached()).toStrictEqual([3])
    expect(station(3).attributes()).toHaveProperty('data-read')
    expect(ringsOn(face.element)).toStrictEqual(ringsIn(orbit.pulse(3, COUNT)))
  })

  test('turns the swaths and the craft together to the station a reader chooses', async () => {
    await asking('reduce')
    const { face, station } = plate()
    await station(1).trigger('click')
    const turned = (['under', 'craft'] as const).map(part => face.get(`.${orbit.hook(part)}`))
    expect(turned.map(part => part.attributes('transform')))
      .toStrictEqual(turned.map(() => orbit.rotation(circuit.bearing(1, COUNT))))
  })

  test('takes a ring off the page once it has run', async () => {
    await asking('reduce')
    const { face, station } = plate()
    await station(0).trigger('click')
    await face.get('.tr-pulse').trigger('animationend')
    expect(ringsOn(face.element)).toStrictEqual([])
  })

  test('reads nothing where a click lands away from every station', async () => {
    await asking('reduce')
    const { drawn, reached } = plate()
    await drawn.get('.tr-numeral').trigger('click')
    expect(reached()).toStrictEqual([])
  })
})

describe('stepping round the stations by key', () => {
  test.for([
    { from: 0,         key: 'ArrowRight', to: 1 },
    { from: 0,         key: 'ArrowLeft',  to: COUNT - 1 },
    { from: COUNT - 1, key: 'ArrowRight', to: 0 },
    { from: 2,         key: 'Enter',      to: 2 },
    { from: 4,         key: ' ',          to: 4 }
  ])('reads station $to and moves the focus there on $key from station $from', async ({ from, key, to }) => {
    await asking('reduce')
    const { reached, station } = plate()
    await station(from).trigger('keydown', { key })
    expect(reached()).toStrictEqual([to])
    expect(document.activeElement).toBe(station(to).element)
  })

  test('ends the lap before reading the first station when a reader steps on past the last', async () => {
    await asking('reduce')
    const { reached, station } = plate()
    SECTIONS.forEach((_, index) => pressed(station(index).element, 'ArrowRight'))
    expect(reached().slice(-2)).toStrictEqual(['here', 0])
  })

  test('keeps Space from scrolling the page as it chooses a station', async () => {
    await asking('reduce')
    const { station } = plate()
    expect(pressed(station(2).element, ' ').defaultPrevented).toBe(true)
  })

  test('passes over a key that steps nowhere', async () => {
    await asking('reduce')
    const { reached, station } = plate()
    await station(0).trigger('keydown', { key: 'a' })
    expect(reached()).toStrictEqual([])
  })
})
