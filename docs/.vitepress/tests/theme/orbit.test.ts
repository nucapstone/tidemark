// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import * as orbit               from '../../lib/shared/orbit.ts'
import { ORBIT }                from '../../lib/shared/orbit-schemas.ts'
import { SECTIONS }             from '../../lib/shared/registries.ts'
import * as svg                 from '../../lib/shared/svg.ts'
import * as orbiting            from '../../theme/components/orbit.ts'
import { numbersOf }            from '../common/markup.ts'
import { INK }                  from '../common/measure.ts'
import { asking, frames, test } from '../common/mounting.ts'

const COUNT  = SECTIONS.length
const FRAME  = 1 / 60
const LABELS = SECTIONS.map(section => section.label)
const LEFT   = 40
const MIDDLE = orbit.middle()
const REST   = orbit.resting(COUNT)
const TOP    = 100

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
 * The plate as the page mounts it, which tells the page every station it reads,
 * shown at half the size it was drawn at and away from the window's corner.
 */
const plate = () => {
  const drawn = mount(orbiting.OrbitPlate, { attachTo: document.body })
  const face  = drawn.get<HTMLElement>('.tm-orbit-face')
  vi.spyOn(face.element, 'getBoundingClientRect')
    .mockReturnValue(DOMRect.fromRect({ height: ORBIT.size / 2, width: ORBIT.size / 2, x: LEFT, y: TOP }))
  return {
    drawn   : drawn,
    face    : face,
    reached : (): unknown[] => (drawn.emitted('read') ?? []).map(([reached]) => reached),
    station : (index: number) => drawn.get(`[data-station="${index}"]`)
  }
}

/**
 * Where a pointer stands over the plate at `degrees` round the ground track, on
 * a plate the page shows at half the size it was drawn at.
 */
const pointerAt = (degrees: number) => {
  const [x, y] = orbit.pointAt(degrees, ORBIT.track)
  return { clientX: LEFT + x / 2, clientY: TOP + y / 2 }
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
 * The bearing the swaths are turned to on `face`.
 */
const turnOf = (face: Element): number =>
  numbersOf(face.querySelector('.tm-orbit-under')!.getAttribute('transform') ?? '')[0]!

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

  test('counts a frame the browser held back as a stall at most', () => {
    const { face } = plate()
    frames(FRAME)
    vi.mocked(requestAnimationFrame).mock.lastCall![0](10_000)
    expect(Math.abs(turnOf(face.element) - REST)).toBeLessThanOrEqual(ORBIT.stall * 360 / ORBIT.lap)
  })

  test('flies on the browser’s clock, reading every station and then this address', () => {
    const { reached } = plate()
    frames(ORBIT.lap + 0.5)
    expect(reached()).toStrictEqual([...SECTIONS.keys(), 'here'])
  })

})

describe('choosing a station on the plate', () => {
  test('reads the station a reader clicks', async () => {
    await asking('reduce')
    const { reached, station } = plate()
    await station(3).trigger('click')
    expect(reached()).toStrictEqual([3])
  })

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

  test('reads nothing where a click lands away from every station', async () => {
    await asking('reduce')
    const { drawn, reached } = plate()
    await drawn.get('.tm-orbit-numeral').trigger('click')
    expect(reached()).toStrictEqual([])
  })

})

describe('dragging round the plate', () => {
  test('turns the craft wherever a reader drags it round the orbit, until they let go', async () => {
    await asking('reduce')
    const { face, reached } = plate()
    const capture           = vi.spyOn(face.element, 'setPointerCapture')
    await face.trigger('pointerdown', { ...pointerAt(orbit.bearing(0, COUNT)), pointerId: 7 })
    await face.trigger('pointermove', pointerAt(0))
    await face.trigger('pointermove', pointerAt(orbit.bearing(2, COUNT)))
    await face.trigger('pointerup')
    await face.trigger('pointermove', pointerAt(orbit.bearing(4, COUNT)))
    expect(reached()).toStrictEqual([0, 2])
    expect(capture).toHaveBeenCalledWith(7)
  })

  test('lets go of the drag once the browser takes the pointer back', async () => {
    await asking('reduce')
    const { face, reached } = plate()
    await face.trigger('pointerdown', pointerAt(orbit.bearing(0, COUNT)))
    await face.trigger('pointercancel')
    await face.trigger('pointermove', pointerAt(orbit.bearing(2, COUNT)))
    expect(reached()).toStrictEqual([0])
  })

  test('leaves the dragging to the stations where a press lands on one', async () => {
    await asking('reduce')
    const { face, reached, station } = plate()
    await station(1).trigger('pointerdown', pointerAt(orbit.bearing(1, COUNT)))
    await face.trigger('pointermove', pointerAt(orbit.bearing(2, COUNT)))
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
