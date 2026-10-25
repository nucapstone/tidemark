import { describe, expect, it } from 'vitest'

import { type Rect, placement } from '../../../lib/shared/common/seating.ts'
import { SEATING }              from '../../../lib/shared/drawing/schemas.ts'

const ROOM = { height: 800, width: 1200 }

const panel = (width = 300, height = 120): Rect =>
  ({ bottom: height, height, left: 0, top: 0, width })

const word = (left: number, top: number): Rect =>
  ({ bottom: top + 20, height: 20, left, top, width: 80 })

describe('seating a panel', () => {
  it('opens under the word where the room below is enough', () => {
    const seat = placement(word(500, 100), panel(), ROOM)
    expect(seat.above).toBe(false)
    expect(seat.top).toBe(120 + SEATING.gap)
  })

  it('opens over the word where the room below has run out', () => {
    const seat = placement(word(500, 700), panel(), ROOM)
    expect(seat.above).toBe(true)
    expect(seat.top).toBe(700 - 120 - SEATING.gap)
  })

  it('stays under the word where neither side has room, since the page scrolls down', () => {
    const seat = placement(word(500, 60), panel(300, 700), ROOM)
    expect(seat.above).toBe(false)
  })

  it('centers the panel on the word it explains', () => {
    expect(placement(word(500, 100), panel(), ROOM).left).toBe(500 + 40 - 150)
  })

  it.each([
    { left: SEATING.edge,                    says: 'past the left edge',  word: word(10, 100)   },
    { left: ROOM.width - 300 - SEATING.edge, says: 'past the right edge', word: word(1150, 100) }
  ])('holds a panel that would open $says inside the window', ({ left, word: at }) => {
    expect(placement(at, panel(), ROOM).left).toBe(left)
  })

  it('holds a panel wider than the window against its left edge rather than off both', () => {
    expect(placement(word(100, 100), panel(1400), ROOM).left).toBe(SEATING.edge)
  })

  it('holds a tall panel inside a short window rather than letting its foot run off the screen', () => {
    const phone = { height: 780, width: 390 }
    const seat  = placement(word(150, 300), panel(300, 460), phone)
    expect(seat.top).toBeGreaterThanOrEqual(SEATING.edge)
    expect(seat.top + 460).toBeLessThanOrEqual(phone.height - SEATING.edge)
  })

  it('seats a panel taller than the whole window at its top edge, which is all the room there is', () => {
    const seat = placement(word(150, 300), panel(300, 900), { height: 780, width: 390 })
    expect(seat.top).toBe(SEATING.edge)
  })
})

describe('a panel whose word leaves the window', () => {
  it.each([
    { says: 'the top',  top: -200 + 20 + SEATING.gap, word: word(500, -200) },
    { says: 'the foot', top: 900 - 120 - SEATING.gap, word: word(500, 900)  }
  ])('leaves with its word once the word scrolls past $says of the window', ({ top, word: at }) => {
    expect(placement(at, panel(), ROOM).top).toBe(top)
  })
})
