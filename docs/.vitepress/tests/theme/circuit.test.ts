// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import * as orbit                from '../../lib/shared/orbit.ts'
import { ORBIT }                 from '../../lib/shared/orbit-schemas.ts'
import { SECTIONS }              from '../../lib/shared/registries.ts'
import * as svg                  from '../../lib/shared/svg.ts'
import { Circuit, type Reached } from '../../theme/circuit.ts'
import { test }                  from '../common/mounting.ts'

const COUNT  = SECTIONS.length
const FRAME  = 1 / 60
const LABELS = SECTIONS.map(section => section.label)
const MIDDLE = orbit.middle()
const REST   = orbit.resting(COUNT)

/**
 * The orbit written onto an empty page, with a circuit over it that tells a
 * test every station it reads.
 */
const circling = () => {
  document.body.innerHTML = `<div>${orbit.orbitPlate(LABELS, 'An orbit')}</div>`
  const face    = document.body.firstElementChild!
  const read    = vi.fn<(reached: Reached) => void>()
  const circuit = new Circuit(face, read)
  circuit.paint()

  return { circuit, face, reached: (): unknown[] => read.mock.calls.map(([reached]) => reached) }
}

/**
 * Runs the circuit on its own clock for `seconds`, one frame at a time.
 */
const fly = (circuit: Circuit, seconds: number): void => {
  for (let at = 0; at < seconds; at += FRAME) {
    circuit.advance(FRAME)
    circuit.paint()
  }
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

})

describe('steering the circuit', () => {
  test('closes a share of the way each frame, at the chase in flight and the settle in a hold', () => {
    const { circuit } = circling()
    circuit.moving = true
    const closed = (): number => {
      const from = circuit.angle
      circuit.advance(FRAME)
      return Math.round((circuit.angle - from) / (circuit.target - from) / FRAME * 100) / 100
    }
    const flying  = closed()
    circuit.aim(3)
    const steered = closed()
    circuit.hold = 0
    circuit.held = true
    expect([flying, steered, closed()]).toStrictEqual([ORBIT.chase, ORBIT.settle, ORBIT.settle])
  })

  test('takes the craft no further while held, and lets it go on round once it is not', () => {
    const { circuit, reached } = circling()
    circuit.moving = true
    circuit.held   = true
    fly(circuit, 2)
    expect([circuit.target, reached()]).toStrictEqual([REST, []])
    circuit.held = false
    fly(circuit, 2)
    expect(reached()).toStrictEqual([0])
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

  test('keeps holding a station a reader steered to across the gap through the lap’s end', () => {
    const { circuit, reached } = circling()
    circuit.moving = true
    fly(circuit, ORBIT.lap - 1)
    circuit.aim(0)
    fly(circuit, ORBIT.dwell + 2)
    expect(reached().slice(-2)).toStrictEqual(['here', 0])
    expect(orbit.turned(circuit.target - orbit.bearing(0, COUNT))).toBe(0)
  })

  test('holds a station it was steered to, then goes on round', () => {
    const { circuit, reached } = circling()
    circuit.moving = true
    circuit.aim(3)
    expect([circuit.angle, reached()]).toStrictEqual([REST, []])
    fly(circuit, ORBIT.hold - 0.5)
    expect([orbit.turned(circuit.target - orbit.bearing(3, COUNT)), reached().at(-1)]).toStrictEqual([0, 3])
    fly(circuit, 3)
    expect(reached().at(-1)).toBe(4)
  })
})
