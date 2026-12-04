import { describe, expect, it } from 'vitest'

import * as circuit      from '../../../../docs/.vitepress/lib/shared/orbit/circuit.ts'
import { FLIGHT, ORBIT } from '../../../../docs/.vitepress/lib/shared/orbit/schemas.ts'
import { SECTIONS }      from '../../../../docs/.vitepress/lib/shared/site/registries.ts'

const COUNT = SECTIONS.length
const FRAME = 1 / 60
const REST  = circuit.resting(COUNT)

/**
 * What a frame tells a reader, a station the swaths reached or this address a
 * lap ended on.
 */
type Told = number | 'here'

/**
 * Runs `flight` on its own clock for `seconds`, one frame at a time, and
 * returns every frame it showed.
 */
const fly = (flight: circuit.Circuit, seconds: number, held = false): circuit.Frame[] =>
  Array.from({ length: Math.round(seconds / FRAME) }, () => flight.advance(FRAME, held))

/**
 * What `frames` tell a reader in order, meaning each lap's end on this address
 * and each station the swaths reach.
 */
const told = (frames: readonly circuit.Frame[]): Told[] => frames.flatMap(({ lapped, reached }) =>
  [lapped ? 'here' : null, reached].filter((one): one is Told => one !== null))

describe('the stations round the orbit', () => {
  it('stands the first at twelve o’clock and spreads the rest evenly round', () => {
    const bearings = SECTIONS.map((_, index) => circuit.bearing(index, COUNT))
    expect(bearings[0]).toBe(-90)
    expect(bearings.slice(1).map((bearing, index) => bearing - bearings[index]!))
      .toStrictEqual(bearings.slice(1).map(() => expect.closeTo(360 / COUNT)))
  })

  it('rests the craft halfway between the last station and the first', () => {
    expect(REST).toBeCloseTo(-90 - 180 / COUNT)
  })

  it.each(SECTIONS.map((_, index) => index))('reads station %i under the craft, a turn on or back', index => {
    const bearing = circuit.bearing(index, COUNT)
    const angles  = [bearing, bearing + 360, bearing + 720, bearing - 720]
    expect(angles.map(angle => circuit.readAt(angle, COUNT))).toStrictEqual(angles.map(() => index))
  })

  it('reads a station only while it stands inside the sector under the craft', () => {
    const edge = circuit.bearing(0, COUNT) + ORBIT.sector / 2
    expect([circuit.readAt(edge - 0.01, COUNT), circuit.readAt(edge + 0.01, COUNT)]).toStrictEqual([0, null])
  })

  it.each([
    { degrees: 10,   expected: 10   },
    { degrees: 190,  expected: -170 },
    { degrees: -190, expected: 170  },
    { degrees: 730,  expected: 10   },
    { degrees: -730, expected: -10  },
    { degrees: 180,  expected: -180 }
  ])('brings $degrees into the half turn either side, as $expected', ({ degrees, expected }) => {
    expect(circuit.turned(degrees)).toBe(expected)
  })
})

describe('steering the circuit', () => {
  it('rests the craft in the gap, where the swaths reach no station', () => {
    const flight = new circuit.Circuit(COUNT)
    expect([flight.angle, circuit.readAt(flight.angle, COUNT)]).toStrictEqual([REST, null])
  })

  it('reads a station once the swaths reach it, and not again while they stay on it', () => {
    const flight = new circuit.Circuit(COUNT)
    flight.aim(2)
    expect(flight.arrive())
      .toStrictEqual({ angle: expect.closeTo(circuit.bearing(2, COUNT)), lapped: false, reached: 2 })
    expect(flight.advance(FRAME, true).reached).toBeNull()
  })

  it('steers the short way round, back across the gap with no lap ended', () => {
    const flight = new circuit.Circuit(COUNT)
    flight.aim(COUNT - 1)
    expect(flight.arrive())
      .toStrictEqual({
        angle   : expect.closeTo(circuit.bearing(COUNT - 1, COUNT) - 360),
        lapped  : false,
        reached : COUNT - 1
      })
  })

  it('ends a lap each time the craft passes forward through the gap, after stepping back across it', () => {
    const flight = new circuit.Circuit(COUNT)
    flight.aim(COUNT - 1)
    const back = flight.arrive()
    flight.aim(0)
    expect(told([back, flight.arrive()])).toStrictEqual([COUNT - 1, 'here', 0])
  })

})

describe('how the craft closes on where it is headed', () => {
  it('closes the same share of the way each frame, flying or held on a station', () => {
    const flight = new circuit.Circuit(COUNT)
    const closed = (): number => {
      const from = flight.angle
      flight.advance(FRAME)
      return Math.round((flight.angle - from) / (flight.target - from) / FRAME * 100) / 100
    }
    const flying = closed()
    flight.aim(3)
    expect([flying, closed()]).toStrictEqual([FLIGHT.ease, FLIGHT.ease])
  })

  it('takes the craft no further while held, and lets it go on round once it is not', () => {
    const flight = new circuit.Circuit(COUNT)
    const held   = told(fly(flight, 2, true))
    expect([flight.target, held]).toStrictEqual([REST, []])
    expect(told(fly(flight, 2))).toStrictEqual([0])
  })

  it('holds a station it was steered to, then goes on round', () => {
    const flight = new circuit.Circuit(COUNT)
    flight.aim(3)
    expect(flight.angle).toBe(REST)
    expect(told(fly(flight, FLIGHT.hold - 0.5)).at(-1)).toBe(3)
    expect(circuit.turned(flight.target - circuit.bearing(3, COUNT))).toBe(0)
    expect(told(fly(flight, 3)).at(-1)).toBe(4)
  })
})

describe('the circuit on its own clock', () => {
  it('reads every station in reading order, then ends the lap on this address', () => {
    expect(told(fly(new circuit.Circuit(COUNT), FLIGHT.lap + 0.5)))
      .toStrictEqual([...SECTIONS.keys(), 'here'])
  })

  it('holds in the gap a while once a lap ends, before it goes round again', () => {
    const flight = new circuit.Circuit(COUNT)
    expect(told(fly(flight, FLIGHT.lap + FLIGHT.dwell - 0.5)).at(-1)).toBe('here')
    expect(told(fly(flight, 2)).at(-1)).toBe(0)
  })

  it('keeps holding a station a reader steered to across the gap through the lap’s end', () => {
    const flight = new circuit.Circuit(COUNT)
    fly(flight, FLIGHT.lap - 1)
    flight.aim(0)
    expect(told(fly(flight, FLIGHT.dwell + 2)).slice(-2)).toStrictEqual(['here', 0])
    expect(circuit.turned(flight.target - circuit.bearing(0, COUNT))).toBe(0)
  })
})
