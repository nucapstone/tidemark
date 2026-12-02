import { describe, expect, it } from 'vitest'

import { Ramp }  from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/ramp.ts'
import { LANES } from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/schemas.ts'

const { pace, ramp } = LANES.run

describe('a move long enough to reach the lanes’ pace', () => {
  const move = new Ramp(0, 2000)

  it('takes its cruise at that pace and an easing at each end', () => {
    expect(move.time).toBeCloseTo((2000 - pace * ramp) / pace + 2 * ramp, 9)
  })

  it('lands where it was sent, halfway there halfway through', () => {
    expect([move.at(0), move.at(move.time)]).toStrictEqual([0, 2000])
    expect(move.at(move.time / 2)).toBeCloseTo(1000, 9)
  })

  it('runs at the lanes’ pace between its easings', () => {
    const step = 0.01
    expect((move.at(move.time / 2 + step) - move.at(move.time / 2)) / step).toBeCloseTo(pace, 6)
  })

  it('holds where it lands past its own end, and where it set out before its start', () => {
    expect([move.at(-1), move.at(move.time + 1)]).toStrictEqual([0, 2000])
  })
})

describe('a move too short to reach the lanes’ pace', () => {
  const move = new Ramp(500, 400)

  it('runs back toward a place behind it', () => {
    expect([move.at(0), move.at(move.time)]).toStrictEqual([500, 400])
    expect(move.at(move.time / 2)).toBeCloseTo(450, 9)
  })

  it('peaks short of the lanes’ pace', () => {
    const step = 0.001
    expect(Math.abs(move.at(move.time / 2 + step) - move.at(move.time / 2)) / step).toBeLessThan(pace)
  })

  it('never passes where it was sent', () => {
    const places = Array.from({ length: 50 }, (_, index) => move.at(index / 49 * move.time))
    expect(places).toStrictEqual(places.toSorted((one, two) => two - one))
  })
})

describe('a move that goes nowhere', () => {
  it('takes no time and stays where it stands', () => {
    const still = new Ramp(300, 300)
    expect([still.time, still.at(1)]).toStrictEqual([0, 300])
  })
})
