// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import * as orbit       from '../../lib/shared/orbit.ts'
import { ORBIT }        from '../../lib/shared/orbit-schemas.ts'
import { SECTIONS }     from '../../lib/shared/registries.ts'
import * as svg         from '../../lib/shared/svg.ts'
import * as orbiting    from '../../theme/components/orbit.ts'
import { INK }          from '../common/measure.ts'
import { asking, test } from '../common/mounting.ts'

const COUNT  = SECTIONS.length
const FRAME  = 1 / 60
const LABELS = SECTIONS.map(section => section.label)
const MIDDLE = orbit.middle()
const REST   = orbit.resting(COUNT)

/**
 * Hands every canvas the page makes a context that measures any text as the
 * 404's ink.
 */
const measuring = (): void => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ measureText: () => INK } as unknown as CanvasRenderingContext2D)
}

/**
 * The orbit written onto an empty page, with a circuit over it that tells a
 * test every station it reads.
 */
const circling = () => {
  document.body.innerHTML = `<div>${orbit.orbitPlate(LABELS, 'An orbit')}</div>`
  const face    = document.body.firstElementChild!
  const read    = vi.fn<(reached: orbiting.Reached) => void>()
  const circuit = new orbiting.Circuit(face, read)
  circuit.paint()

  return { circuit, face, reached: (): unknown[] => read.mock.calls.map(([reached]) => reached) }
}

/**
 * Runs the circuit on its own clock for `seconds`, one frame at a time.
 */
const fly = (circuit: orbiting.Circuit, seconds: number): void => {
  for (let at = 0; at < seconds; at += FRAME) {
    circuit.advance(FRAME)
    circuit.paint()
  }
}

/**
 * Runs the browser's clock on a page whose frames never fire of themselves,
 * handing each frame the one before it asked for.
 */
const frames = (seconds: number): void => {
  for (let at = 1; at <= seconds / FRAME; at += 1) {
    vi.mocked(requestAnimationFrame).mock.lastCall![0](at * FRAME * 1000)
  }
}

/**
 * The plate as the page mounts it, which tells the page every station it reads,
 * measured as a square of the size it was drawn at.
 */
const plate = () => {
  const drawn = mount(orbiting.OrbitPlate, { attachTo: document.body })
  const face  = drawn.get<HTMLElement>('.tm-orbit-face')
  vi.spyOn(face.element, 'getBoundingClientRect')
    .mockReturnValue(DOMRect.fromRect({ height: ORBIT.size, width: ORBIT.size }))
  return {
    drawn   : drawn,
    face    : face,
    reached : (): unknown[] => (drawn.emitted('read') ?? []).map(([reached]) => reached),
    station : (index: number) => drawn.get(`[data-station="${index}"]`)
  }
}

/**
 * Where a pointer stands over the plate at `degrees` round the ground track, on
 * a plate measured at the size it was drawn at.
 */
const pointerAt = (degrees: number) => {
  const [clientX, clientY] = orbit.pointAt(degrees, ORBIT.track)
  return { clientX, clientY }
}

const transformOf = (face: Element, named: string): string | null =>
  face.querySelector(named)!.getAttribute('transform')

const wakeOf = (face: Element): string | null =>
  face.querySelector('.tm-orbit-wake')!.getAttribute('stroke-dasharray')

describe('the circuit', () => {
  test('rests the craft in the gap before the first station, where it reads nothing', () => {
    const { face, reached } = circling()
    expect(transformOf(face, '.tm-orbit-under')).toBe(orbit.rotation(REST))
    expect([reached(), wakeOf(face)]).toStrictEqual([[], '0 360'])
  })

  test('turns the swaths and the craft together to where the craft stands', () => {
    const { circuit, face } = circling()
    const parts = ['.tm-orbit-under', '.tm-orbit-craft']
    circuit.aim(1)
    expect(parts.map(named => transformOf(face, named)))
      .toStrictEqual(parts.map(() => orbit.rotation(orbit.bearing(1, COUNT))))
  })

  test('reads a station once the swaths reach it, pins it, and rings it once', () => {
    const { circuit, face, reached } = circling()
    circuit.aim(2)
    circuit.paint()
    const [x, y] = orbit.stations(COUNT)[2]!
    expect(reached()).toStrictEqual([2])
    expect(face.querySelector('[data-station="2"]')!.classList).toContain('tm-read')
    expect([...face.querySelectorAll('.tm-orbit-pulse')].map(ring => ['cx', 'cy', 'r'].map(named =>
      ring.getAttribute(named)))).toStrictEqual([[svg.fmt(x), svg.fmt(y), svg.fmt(ORBIT.halo)]])
  })

  test('takes a ring off the page once it has run', () => {
    const { circuit, face } = circling()
    circuit.aim(0)
    face.querySelector('.tm-orbit-pulse')!.dispatchEvent(new Event('animationend', { bubbles: true }))
    expect(face.querySelector('.tm-orbit-pulse')).toBeNull()
  })

  test('steers the short way round, back across the gap with no lap ended and no wake laid', () => {
    const { circuit, face, reached } = circling()
    circuit.aim(COUNT - 1)
    expect(circuit.angle).toBe(orbit.bearing(COUNT - 1, COUNT) - 360)
    expect([reached(), wakeOf(face)]).toStrictEqual([[COUNT - 1], '0 360'])
  })

})

describe('the circuit on its own clock', () => {
  test('reads every station in reading order, then ends the lap on this address', () => {
    const { circuit, reached } = circling()
    circuit.moving = true
    fly(circuit, ORBIT.lap + 0.5)
    expect(reached()).toStrictEqual([...SECTIONS.keys(), 'here'])
  })

  test('clears the pins at a lap’s end, draws the miss in on the 404, and lays the wake from the gap', () => {
    const { circuit, face } = circling()
    circuit.moving = true
    fly(circuit, ORBIT.lap + 0.5)
    const miss = face.querySelector('.tm-orbit-miss')!
    expect(face.querySelectorAll('.tm-read')).toHaveLength(0)
    expect(['cx', 'cy', 'r'].map(named => Number(miss.getAttribute(named))))
      .toStrictEqual([...MIDDLE, orbit.bands()[0] - ORBIT.swath / 2])
    expect(wakeOf(face)).toBe(`${svg.fixed(circuit.angle - REST - 360, 2)} 360`)
  })

  test('holds in the gap a while once a lap ends, before it goes round again', () => {
    const { circuit, reached } = circling()
    circuit.moving = true
    fly(circuit, ORBIT.lap + ORBIT.dwell - 0.5)
    expect(reached().at(-1)).toBe('here')
    fly(circuit, 2)
    expect(reached().at(-1)).toBe(0)
  })

  test('holds a station it was steered to, then goes on round', () => {
    const { circuit, reached } = circling()
    circuit.moving = true
    circuit.aim(3)
    fly(circuit, ORBIT.hold - 0.5)
    expect([orbit.turned(circuit.target - orbit.bearing(3, COUNT)), reached().at(-1)]).toStrictEqual([0, 3])
    fly(circuit, 3)
    expect(reached().at(-1)).toBe(4)
  })
})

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
    await face.trigger('pointerdown', pointerAt(orbit.bearing(0, COUNT)))
    await face.trigger('pointermove', pointerAt(0))
    await face.trigger('pointermove', pointerAt(orbit.bearing(2, COUNT)))
    await face.trigger('pointerup')
    await face.trigger('pointermove', pointerAt(orbit.bearing(4, COUNT)))
    expect(reached()).toStrictEqual([0, 2])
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
    const { face } = circling()
    measuring()
    orbiting.placeNumeral(face)
    const numeral = face.querySelector('.tm-orbit-numeral')!
    expect(['x', 'y'].map(named => numeral.getAttribute(named)))
      .toStrictEqual(orbit.centered(INK, MIDDLE).map(value => svg.fixed(value, 2)))
    expect([numeral.getAttribute('text-anchor'), numeral.hasAttribute('dy')]).toStrictEqual(['start', false])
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
    const { face } = circling()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    orbiting.placeNumeral(face)
    expect(face.querySelector('.tm-orbit-numeral')!.getAttribute('text-anchor')).toBe('middle')
  })
})
