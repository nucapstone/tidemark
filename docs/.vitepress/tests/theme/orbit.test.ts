// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import * as orbit               from '../../lib/shared/orbit.ts'
import { FLIGHT, ORBIT }        from '../../lib/shared/orbit-schemas.ts'
import { SECTIONS }             from '../../lib/shared/registries.ts'
import * as svg                 from '../../lib/shared/svg.ts'
import * as orbiting            from '../../theme/components/orbit.ts'
import { INK }                  from '../common/measure.ts'
import { asking, frames, test } from '../common/mounting.ts'

const COUNT  = SECTIONS.length
const LABELS = SECTIONS.map(section => section.label)
const MIDDLE = orbit.middle()

/**
 * The orbit written onto an empty page as the plate writes it, before any
 * clock or reader moves it.
 */
const written = (): Element => {
  document.body.innerHTML = `<div>${orbit.orbitPlate(LABELS, 'An orbit')}</div>`
  return document.body.firstElementChild!
}

/**
 * Hands every canvas the page makes a context that measures any text as the
 * 404's ink, and returns it so a test reads the font it was set in.
 */
const measuring = (): { font: string, fontKerning: string } => {
  const context = { font: '', fontKerning: '', measureText: () => INK }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D)

  return context
}

/**
 * The plate as the page mounts it, which tells the page every station it reads.
 */
const plate = () => {
  const drawn = mount(orbiting.OrbitPlate, { attachTo: document.body })
  return {
    drawn   : drawn,
    face    : drawn.get<HTMLElement>('.tm-orbit-face'),
    reached : (): unknown[] => (drawn.emitted('read') ?? []).map(([reached]) => reached),
    station : (index: number) => drawn.get(`[data-station="${index}"]`)
  }
}

/**
 * The circle each ring a station or the miss left on `face` is drawn as.
 */
const ringsOf = (face: Element, kind: string): number[][] =>
  [...face.querySelectorAll(`.tm-orbit-${kind}`)].map(ring => ['cx', 'cy', 'r'].map(named =>
    Number(ring.getAttribute(named))))

/**
 * Presses `key` on `station`, as a reader's keyboard would.
 */
const pressed = (station: Element, key: string): KeyboardEvent => {
  const press = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })
  station.dispatchEvent(press)

  return press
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
    expect(face.findAll('.tm-read')).toHaveLength(0)
    expect(ringsOf(face.element, 'miss'))
      .toStrictEqual([[...orbit.address(), orbit.bands()[0] - ORBIT.swath / 2 - ORBIT.here]])
  })

})

describe('choosing a station on the plate', () => {
  test('reads the station a reader clicks, pins it, and rings it once from its halo', async () => {
    await asking('reduce')
    const { face, reached, station } = plate()
    await station(3).trigger('click')
    expect(reached()).toStrictEqual([3])
    expect(station(3).classes()).toContain('tm-read')
    expect(ringsOf(face.element, 'pulse')).toStrictEqual([[...orbit.stations(COUNT)[3]!, ORBIT.halo]]
      .map(circle => circle.map(value => Number(svg.fmt(value)))))
  })

  test('turns the swaths and the craft together to the station a reader chooses', async () => {
    await asking('reduce')
    const { face, station } = plate()
    await station(1).trigger('click')
    expect(['.tm-orbit-under', '.tm-orbit-craft'].map(named => face.get(named).attributes('transform')))
      .toStrictEqual(['under', 'craft'].map(() => orbit.rotation(orbit.bearing(1, COUNT))))
  })

  test('takes a ring off the page once it has run', async () => {
    await asking('reduce')
    const { face, station } = plate()
    await station(0).trigger('click')
    await face.get('.tm-orbit-pulse').trigger('animationend')
    expect(face.find('.tm-orbit-pulse').exists()).toBe(false)
  })

  test('reads nothing where a click lands away from every station', async () => {
    await asking('reduce')
    const { drawn, reached } = plate()
    await drawn.get('.tm-orbit-numeral').trigger('click')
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

describe('setting the 404', () => {
  test('stands the 404’s measured ink on the middle every circle shares', () => {
    const face    = written()
    const context = measuring()
    orbiting.placeNumeral(face)
    const numeral                              = face.querySelector('.tm-orbit-numeral')!
    const { fontFamily, fontSize, fontWeight } = getComputedStyle(numeral)
    expect(['x', 'y'].map(named => numeral.getAttribute(named)))
      .toStrictEqual(orbit.centered(INK, MIDDLE).map(value => svg.fixed(value, 2)))
    expect([numeral.getAttribute('text-anchor'), numeral.hasAttribute('dy')]).toStrictEqual(['start', false])
    expect([context.font, context.fontKerning])
      .toStrictEqual([`${fontWeight} ${fontSize} ${fontFamily}`, 'normal'])
  })

  test('sets the 404 by its ink once the faces it is set in have loaded', async ({ onTestFinished }) => {
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } })
    onTestFinished(() => { Reflect.deleteProperty(document, 'fonts') })
    measuring()
    const { drawn } = plate()
    await flushPromises()
    expect(drawn.get('.tm-orbit-numeral').attributes('text-anchor')).toBe('start')
  })

  test('leaves the 404 on the middle by its type where the page can measure no text', () => {
    const face = written()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    orbiting.placeNumeral(face)
    expect(face.querySelector('.tm-orbit-numeral')!.getAttribute('text-anchor')).toBe('middle')
  })
})
