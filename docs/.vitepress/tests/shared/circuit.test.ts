import { describe, expect, it } from 'vitest'

import { Circuit, type Frame, type Reached } from '../../lib/shared/circuit.ts'
import * as orbit                            from '../../lib/shared/orbit.ts'
import { FLIGHT }                            from '../../lib/shared/orbit-schemas.ts'
import { SECTIONS }                          from '../../lib/shared/registries.ts'

const COUNT = SECTIONS.length
const FRAME = 1 / 60
const REST  = orbit.resting(COUNT)

/**
 * Runs `circuit` on its own clock for `seconds`, one frame at a time, and
 * returns every frame it showed.
 */
const fly = (circuit: Circuit, seconds: number): Frame[] =>
  Array.from({ length: Math.round(seconds / FRAME) }, () => circuit.advance(FRAME))

/**
 * What `frames` tell a reader in order, meaning each lap's end on this address
 * and each station the swaths reach.
 */
const told = (frames: readonly Frame[]): Reached[] => frames.flatMap(({ lapped, reached }) =>
  [lapped ? 'here' : null, reached].filter((one): one is Reached => one !== null))

describe('the circuit at rest', () => {
  it('rests the craft in the gap before the first station, where it reads nothing', () => {
    expect(new Circuit(COUNT).observe()).toStrictEqual({ angle: REST, lapped: false, reached: null })
  })

  it('reads a station once the swaths reach it, and not again while they stay on it', () => {
    const circuit = new Circuit(COUNT)
    circuit.aim(2)
    expect(circuit.arrive()).toStrictEqual({ angle: orbit.bearing(2, COUNT), lapped: false, reached: 2 })
    expect(circuit.observe().reached).toBeNull()
  })
})

describe('steering the circuit', () => {
  it('steers the short way round, back across the gap with no lap ended', () => {
    const circuit = new Circuit(COUNT)
    circuit.aim(COUNT - 1)
    expect(circuit.arrive())
      .toStrictEqual({ angle: orbit.bearing(COUNT - 1, COUNT) - 360, lapped: false, reached: COUNT - 1 })
  })

  it('ends a lap each time the craft passes forward through the gap, after stepping back across it', () => {
    const circuit = new Circuit(COUNT)
    circuit.aim(COUNT - 1)
    const back = circuit.arrive()
    circuit.aim(0)
    expect(told([back, circuit.arrive()])).toStrictEqual([COUNT - 1, 'here', 0])
  })

  it('closes a share of the way each frame, at the chase in flight and the settle in a hold', () => {
    const circuit = new Circuit(COUNT)
    const closed  = (): number => {
      const from = circuit.angle
      circuit.advance(FRAME)
      return Math.round((circuit.angle - from) / (circuit.target - from) / FRAME * 100) / 100
    }
    const flying  = closed()
    circuit.aim(3)
    const steered = closed()
    circuit.hold  = 0
    circuit.held  = true
    expect([flying, steered, closed()]).toStrictEqual([FLIGHT.chase, FLIGHT.settle, FLIGHT.settle])
  })

  it('takes the craft no further while held, and lets it go on round once it is not', () => {
    const circuit = new Circuit(COUNT)
    circuit.held  = true
    const held    = told(fly(circuit, 2))
    expect([circuit.target, held]).toStrictEqual([REST, []])
    circuit.held = false
    expect(told(fly(circuit, 2))).toStrictEqual([0])
  })

  it('holds a station it was steered to, then goes on round', () => {
    const circuit = new Circuit(COUNT)
    circuit.aim(3)
    expect(circuit.angle).toBe(REST)
    expect(told(fly(circuit, FLIGHT.hold - 0.5)).at(-1)).toBe(3)
    expect(orbit.turned(circuit.target - orbit.bearing(3, COUNT))).toBe(0)
    expect(told(fly(circuit, 3)).at(-1)).toBe(4)
  })
})

describe('the circuit on its own clock', () => {
  it('reads every station in reading order, then ends the lap on this address', () => {
    expect(told(fly(new Circuit(COUNT), FLIGHT.lap + 0.5))).toStrictEqual([...SECTIONS.keys(), 'here'])
  })

  it('holds in the gap a while once a lap ends, before it goes round again', () => {
    const circuit = new Circuit(COUNT)
    expect(told(fly(circuit, FLIGHT.lap + FLIGHT.dwell - 0.5)).at(-1)).toBe('here')
    expect(told(fly(circuit, 2)).at(-1)).toBe(0)
  })

  it('keeps holding a station a reader steered to across the gap through the lap’s end', () => {
    const circuit = new Circuit(COUNT)
    fly(circuit, FLIGHT.lap - 1)
    circuit.aim(0)
    expect(told(fly(circuit, FLIGHT.dwell + 2)).slice(-2)).toStrictEqual(['here', 0])
    expect(orbit.turned(circuit.target - orbit.bearing(0, COUNT))).toBe(0)
  })
})
